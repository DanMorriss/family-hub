import { DOCUMENT, Service, effect, inject, signal, untracked } from '@angular/core';
import { BillStore } from '../core/bill-store';
import { LocalRecords } from '../core/local-records';
import { AccountService } from './account.service';
import { BACKEND } from './backend';
import { PictureSync } from './picture-sync';
import { syncOnce } from './sync-once';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'failed';

/** After a change here, so a burst of changes goes as one. */
const CHANGE_DELAY_MS = 1500;
/** After the server says another device changed something. */
const LIVE_DELAY_MS = 300;
/** After a sync that didn't finish. */
const RETRY_MS = 60_000;

/**
 * Keeps this device and the household in step while it's in one: on opening the app, soon
 * after a change here, at once when another device changes something (Supabase Realtime), on
 * coming back online or back to the app, and a minute after a sync that failed.
 */
@Service()
export class SyncService {
  private readonly account = inject(AccountService);
  private readonly local = inject(LocalRecords);
  private readonly bills = inject(BillStore);
  private readonly pictures = inject(PictureSync);
  private readonly getBackend = inject(BACKEND);
  private readonly document = inject(DOCUMENT);

  readonly status = signal<SyncStatus>('off');
  readonly lastSyncedAt = signal<number | null>(null);

  private householdId: string | null = null;
  private stopWatching: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private runAgain = false;

  constructor() {
    effect(() => {
      const id = this.account.household()?.id ?? null;
      untracked(() => void this.follow(id));
    });
    effect(() => {
      this.local.localChanges();
      untracked(() => this.schedule(CHANGE_DELAY_MS));
    });
    this.document.defaultView?.addEventListener('online', () => this.schedule(0));
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'visible') this.schedule(0);
    });
  }

  /** Syncs now, or straight after the sync that's running. */
  syncNow(): Promise<void> {
    if (!this.householdId) return Promise.resolve();
    clearTimeout(this.timer);
    if (this.running) {
      this.runAgain = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.runAgain) {
        this.runAgain = false;
        this.schedule(0);
      }
    });
    return this.running;
  }

  private schedule(delayMs: number): void {
    if (!this.householdId) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delayMs);
  }

  private async follow(id: string | null): Promise<void> {
    if (id === this.householdId) return;
    this.stopWatching?.();
    this.stopWatching = null;
    clearTimeout(this.timer);
    this.householdId = id;
    if (!id) {
      this.status.set('off');
      this.lastSyncedAt.set(null);
      return;
    }
    try {
      const backend = await this.getBackend();
      if (this.householdId !== id) return;
      this.stopWatching = backend.watch(id, () => this.schedule(LIVE_DELAY_MS));
    } catch {
      // Live updates start again with the next household; syncing still runs below
    }
    await this.syncNow();
  }

  private async run(): Promise<void> {
    const id = this.householdId;
    if (!id) return;
    this.status.set('syncing');
    try {
      const backend = await this.getBackend();
      const adult = this.account.adult();
      const seq = this.local.seqFor(id, adult);
      const result = await syncOnce(backend, this.local.all(), seq, adult);
      if (this.householdId !== id) return;
      if (result.roleChanged) {
        // Made an adult, or no longer one, on another device: look it up, then sync again
        await this.account.refreshHousehold();
        if (this.account.adult() === adult) throw new Error('Role not yet known');
        this.schedule(0);
        return;
      }
      this.local.setSeq(id, result.seq, adult);
      if (adult) this.bills.settleTodos();
      this.local.setServerTime(result.serverNow);
      this.lastSyncedAt.set(Date.now());
      this.status.set('synced');
      // In its own time: the records are in step without them
      void this.pictures.sync();
    } catch {
      if (this.householdId !== id) return;
      this.status.set(this.document.defaultView?.navigator.onLine === false ? 'offline' : 'failed');
      this.schedule(RETRY_MS);
    }
  }
}
