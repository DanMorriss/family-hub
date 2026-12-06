import { signal } from '@angular/core';
import { PersistedState } from '../core/storage.service';
import {
  CollectionState,
  RECORD_KINDS,
  SyncedCollection,
  emptyCollection,
  isNewer,
} from '../core/synced-collection';
import { PullPage, ServerRecord, SyncServer } from '../sync/sync-once';

/** An in-memory stand-in for push_records() and pull_records(), with the same rules. */
export class FakeSyncServer implements SyncServer {
  private readonly rows = new Map<string, ServerRecord & { seq: number }>();
  private seq = 0;
  now = 1_000_000;
  pushes = 0;
  /** The kinds push_records() accepts: fewer stands in for a server whose schema is older. */
  kinds: readonly string[] = RECORD_KINDS;

  async pull(after: number, pageSize: number): Promise<PullPage> {
    const records = [...this.rows.values()]
      .filter((r) => r.seq > after)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, pageSize);
    return { now: this.now, records: structuredClone(records) };
  }

  async push(changes: ServerRecord[]): Promise<number> {
    this.pushes++;
    if (changes.some((c) => !this.kinds.includes(c.kind))) {
      throw new Error('Unknown kind of record');
    }
    for (const change of changes) {
      const key = `${change.kind}|${change.id}`;
      const current = this.rows.get(key);
      const incoming = {
        id: change.id,
        updatedAt: change.updated_at,
        deletedAt: change.deleted_at,
        data: change.data,
      };
      const existing = current && {
        id: current.id,
        updatedAt: current.updated_at,
        deletedAt: current.deleted_at,
        data: current.data,
      };
      if (!isNewer(incoming, existing)) continue;
      this.rows.set(key, {
        ...structuredClone(change),
        data: change.deleted_at === null ? structuredClone(change.data) : null,
        seq: ++this.seq,
      });
    }
    return this.now;
  }
}

/** A device's collections, kept in memory, for sync tests with more than one device. */
export function fakeDevice(clock: { now: number }): SyncedCollection<unknown>[] {
  return RECORD_KINDS.map((kind) => {
    const state = signal<CollectionState<unknown>>(emptyCollection());
    const persisted: PersistedState<CollectionState<unknown>> = {
      value: state.asReadonly(),
      set: (v) => state.set(v),
      update: (fn) => state.update(fn),
    };
    return new SyncedCollection<unknown>(
      kind,
      persisted,
      () => clock.now,
      () => undefined,
    );
  });
}
