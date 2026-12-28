import { Signal, computed } from '@angular/core';
import { PersistedState } from './storage.service';

/** The kinds of record a household syncs; the same list as push_records() in supabase/schema.sql. */
export const RECORD_KINDS = [
  'recipe',
  'meal',
  'tick',
  'extra',
  'aisle',
  'note',
  'dish',
  'todo',
  'category',
  'person',
  'bill',
  'bill-payment',
  'bill-setting',
  'bill-email',
  'place',
  'visit',
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/**
 * The kinds only a household's adults can see: the server sends them to no one else, and a
 * device that isn't an adult's doesn't keep them (sync/account.service.ts).
 */
export const ADULT_KINDS: readonly RecordKind[] = [
  'bill',
  'bill-payment',
  'bill-setting',
  'bill-email',
];

/** One saved thing, with when it last changed, so two devices' copies can be merged. */
export interface SyncRecord<T = unknown> {
  id: string;
  /** ms since the epoch, by the server's clock once this device knows it. */
  updatedAt: number;
  /** Set (to updatedAt) when deleted. A deletion is kept, so it can reach other devices. */
  deletedAt: number | null;
  /** null for a deletion. */
  data: T | null;
}

export interface CollectionState<T> {
  records: Record<string, SyncRecord<T>>;
  /** Ids changed here and not yet sent. */
  pending: string[];
}

export const emptyCollection = <T>(): CollectionState<T> => ({ records: {}, pending: [] });

/** Whether `a` should replace `b`: the most recent change wins, and a deletion wins a tie. */
export function isNewer(a: SyncRecord, b: SyncRecord | undefined): boolean {
  if (!b) return true;
  return (
    a.updatedAt > b.updatedAt ||
    (a.updatedAt === b.updatedAt && a.deletedAt !== null && b.deletedAt === null)
  );
}

export interface Change<T> {
  id: string;
  /** null deletes it. */
  data: T | null;
}

/**
 * The records of one kind, saved on this device. The app always reads and writes this copy;
 * sync merges other devices' changes into it and sends the ones made here.
 */
export class SyncedCollection<T> {
  private readonly byId: Signal<Map<string, T>>;
  readonly items: Signal<T[]>;
  /** Each live record with its id. */
  readonly entries: Signal<[string, T][]>;

  constructor(
    readonly kind: RecordKind,
    private readonly state: PersistedState<CollectionState<T>>,
    private readonly now: () => number,
    private readonly onLocalChange: () => void,
  ) {
    this.byId = computed(() => {
      const live = new Map<string, T>();
      for (const record of Object.values(this.state.value().records)) {
        if (record.deletedAt === null && record.data !== null) live.set(record.id, record.data);
      }
      return live;
    });
    this.items = computed(() => [...this.byId().values()]);
    this.entries = computed(() => [...this.byId()]);
  }

  get(id: string): T | undefined {
    return this.byId().get(id);
  }

  put(id: string, data: T): void {
    this.apply([{ id, data }]);
  }

  remove(id: string): void {
    this.apply([{ id, data: null }]);
  }

  /** Several changes saved as one write. */
  apply(changes: Change<T>[]): void {
    const now = this.now();
    let changed = false;
    this.state.update((state) => {
      const records = { ...state.records };
      const pending = new Set(state.pending);
      for (const { id, data } of changes) {
        const previous = records[id];
        if (data === null && (!previous || previous.deletedAt !== null)) continue;
        // Always after the change it replaces, so it wins even if that one's clock was ahead
        const at = Math.max(now, (previous?.updatedAt ?? 0) + 1);
        records[id] = { id, updatedAt: at, deletedAt: data === null ? at : null, data };
        pending.add(id);
        changed = true;
      }
      return changed ? { records, pending: [...pending] } : state;
    });
    if (changed) this.onLocalChange();
  }

  pendingRecords(): SyncRecord<T>[] {
    const { records, pending } = this.state.value();
    return pending.map((id) => records[id]).filter((r): r is SyncRecord<T> => !!r);
  }

  /** Once sent, a record isn't pending, unless it changed again while it was on its way. */
  markSent(sent: SyncRecord<T>[]): void {
    this.state.update(({ records, pending }) => {
      const done = new Set(
        sent
          .filter((s) => {
            const current = records[s.id];
            return current?.updatedAt === s.updatedAt && current.deletedAt === s.deletedAt;
          })
          .map((s) => s.id),
      );
      return { records, pending: pending.filter((id) => !done.has(id)) };
    });
  }

  /** Takes in other devices' records, each only if it's newer than the copy here. */
  merge(incoming: SyncRecord<T>[]): void {
    this.state.update((state) => {
      let changed = false;
      const records = { ...state.records };
      const pending = new Set(state.pending);
      for (const record of incoming) {
        if (!isNewer(record, records[record.id])) continue;
        records[record.id] = record;
        pending.delete(record.id);
        changed = true;
      }
      return changed ? { records, pending: [...pending] } : state;
    });
  }

  /** Everything here is sent at the next sync: on joining a household, to merge it in. */
  markAllPending(): void {
    this.state.update(({ records }) => ({ records, pending: Object.keys(records) }));
  }

  clear(): void {
    this.state.set(emptyCollection());
  }
}
