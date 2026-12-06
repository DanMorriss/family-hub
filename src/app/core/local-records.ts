import { Service, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import {
  CollectionState,
  RECORD_KINDS,
  RecordKind,
  SyncedCollection,
  emptyCollection,
} from './synced-collection';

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

  seqFor(householdId: string): number {
    return this.syncSeqs.value()[householdId] ?? 0;
  }

  setSeq(householdId: string, seq: number): void {
    this.syncSeqs.update((all) => ({ ...all, [householdId]: seq }));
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

  /**
   * Signing out or leaving the household: its data leaves this device, and it's fetched in
   * full again on signing back in.
   */
  clearAll(): void {
    this.all().forEach((c) => c.clear());
    this.syncSeqs.set({});
  }
}
