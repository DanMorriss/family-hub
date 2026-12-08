import { Service, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import {
  ADULT_KINDS,
  CollectionState,
  RECORD_KINDS,
  RecordKind,
  SyncedCollection,
  emptyCollection,
} from './synced-collection';

const KNOWN_KINDS = [...RECORD_KINDS].sort().join(',');
const kindsSeen = (adult: boolean) => (adult ? KNOWN_KINDS : `${KNOWN_KINDS}|not adult`);

/** Every kind of record this device keeps, one collection each, shared by the stores and sync. */
@Service()
export class LocalRecords {
  private readonly storage = inject(StorageService);
  private readonly collections = new Map<RecordKind, SyncedCollection<unknown>>();

  /** The server's clock minus this device's, once known, so every device dates changes alike. */
  private readonly clockOffset = this.storage.persisted('clock-offset', 0);

  /** Goes up on every change made here, so sync knows there's something to send. */
  readonly localChanges = signal(0);

  readonly now = () => Date.now() + this.clockOffset.value();

  collection<T>(kind: RecordKind): SyncedCollection<T> {
    let collection = this.collections.get(kind);
    if (!collection) {
      collection = new SyncedCollection<unknown>(
        kind,
        this.storage.persisted<CollectionState<unknown>>(`records:${kind}`, emptyCollection()),
        this.now,
        () => this.localChanges.update((n) => n + 1),
      );
      this.collections.set(kind, collection);
    }
    return collection as SyncedCollection<T>;
  }

  all(): SyncedCollection<unknown>[] {
    return RECORD_KINDS.map((kind) => this.collection(kind));
  }

  /** The last change fetched from each household: the next sync fetches only what's newer. */
  private readonly syncSeqs = this.storage.persisted<Record<string, number>>('sync-seq', {});
  /**
   * The kinds of record this device knew when it fetched up to each household's seq. A version
   * of the app that didn't know a kind skipped its records, so once it does, fetch everything
   * again (merging is safe to repeat) rather than only what's newer.
   */
  private readonly syncKinds = this.storage.persisted<Record<string, string>>('sync-kinds', {});

  /**
   * `adult`: whether this device sees the adults' kinds of record. Once that changes, everything
   * is fetched again too, as the server sends a different set.
   */
  seqFor(householdId: string, adult: boolean): number {
    if (this.syncKinds.value()[householdId] !== kindsSeen(adult)) return 0;
    return this.syncSeqs.value()[householdId] ?? 0;
  }

  setSeq(householdId: string, seq: number, adult: boolean): void {
    this.syncSeqs.update((all) => ({ ...all, [householdId]: seq }));
    this.syncKinds.update((all) => ({ ...all, [householdId]: kindsSeen(adult) }));
  }

  setServerTime(serverNow: number): void {
    this.clockOffset.set(serverNow - Date.now());
  }

  hasPending(): boolean {
    return this.all().some((c) => c.pendingRecords().length > 0);
  }

  /** Joining a household: everything on this device is merged into it at the next sync. */
  markAllPending(): void {
    this.all().forEach((c) => c.markAllPending());
  }

  /** No longer an adult: the bills leave this device, and anything not yet sent with them. */
  clearAdultKinds(): void {
    ADULT_KINDS.forEach((kind) => this.collection(kind).clear());
  }

  /**
   * Signing out or leaving the household: its data leaves this device, and it's fetched in
   * full again on signing back in.
   */
  clearAll(): void {
    this.all().forEach((c) => c.clear());
    this.syncSeqs.set({});
  }
}
