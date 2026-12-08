import { RECORD_KINDS, RecordKind, SyncRecord, SyncedCollection } from '../core/synced-collection';

/** A record as push_records() and pull_records() in supabase/schema.sql take and give it. */
export interface ServerRecord {
  kind: RecordKind;
  id: string;
  updated_at: number;
  deleted_at: number | null;
  data: unknown;
  seq?: number;
}

export interface PullPage {
  now: number;
  /** Whether the caller is one of the household's adults; missing from an older server. */
  adult?: boolean;
  records: ServerRecord[];
}

/** The two calls sync makes, so it can be tested without a server. */
export interface SyncServer {
  pull(after: number, pageSize: number): Promise<PullPage>;
  /** Gives the server's time. */
  push(changes: ServerRecord[]): Promise<number>;
}

export const PULL_PAGE_SIZE = 500;
export const PUSH_BATCH_SIZE = 200;

export interface SyncResult {
  /** The last seq fetched: the next sync fetches what was written after it. */
  seq: number;
  serverNow: number;
  fetched: number;
  sent: number;
  /**
   * The server says this device is, or isn't, an adult's, unlike it thought: nothing was taken
   * in or sent, as the household should be looked up again first.
   */
  roleChanged?: boolean;
}

const isKind = (kind: string): kind is RecordKind =>
  (RECORD_KINDS as readonly string[]).includes(kind);

function fromServer(r: ServerRecord): SyncRecord {
  return { id: r.id, updatedAt: r.updated_at, deletedAt: r.deleted_at, data: r.data ?? null };
}

function toServer(kind: RecordKind, r: SyncRecord): ServerRecord {
  return { kind, id: r.id, updated_at: r.updatedAt, deleted_at: r.deletedAt, data: r.data };
}

/**
 * One round of sync. Fetches first, merging what the rest of the household changed since `seq`
 * (each record only if it's newer than this device's copy), then sends what changed here.
 */
export async function syncOnce(
  server: SyncServer,
  collections: SyncedCollection<unknown>[],
  seq: number,
  adult = true,
): Promise<SyncResult> {
  const byKind = new Map(collections.map((c) => [c.kind, c]));
  let serverNow = 0;
  let fetched = 0;

  for (;;) {
    const page = await server.pull(seq, PULL_PAGE_SIZE);
    serverNow = page.now;
    if (page.adult !== undefined && page.adult !== adult) {
      return { seq, serverNow, fetched, sent: 0, roleChanged: true };
    }
    const grouped = new Map<RecordKind, SyncRecord[]>();
    for (const record of page.records) {
      seq = Math.max(seq, record.seq ?? seq);
      // A kind this version of the app doesn't know is left alone
      if (!isKind(record.kind)) continue;
      grouped.set(record.kind, [...(grouped.get(record.kind) ?? []), fromServer(record)]);
    }
    for (const [kind, records] of grouped) byKind.get(kind)?.merge(records);
    fetched += page.records.length;
    if (page.records.length < PULL_PAGE_SIZE) break;
  }

  let sent = 0;
  for (const collection of collections) {
    const pending = collection.pendingRecords();
    for (let i = 0; i < pending.length; i += PUSH_BATCH_SIZE) {
      const batch = pending.slice(i, i + PUSH_BATCH_SIZE);
      serverNow = await server.push(batch.map((r) => toServer(collection.kind, r)));
      collection.markSent(batch);
      sent += batch.length;
    }
  }

  return { seq, serverNow, fetched, sent };
}
