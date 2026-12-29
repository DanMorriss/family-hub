import { Service } from '@angular/core';

const DB_NAME = 'meal-planner';
/** Each picture's bytes, by its id: some versions of Safari can't keep a Blob. */
const BYTES = 'pictures';
/** The household each picture has been sent to, by the picture's id. */
const SENT = 'pictures-sent';

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDb(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(BYTES);
    request.result.createObjectStore(SENT);
  };
  return result(request);
}

/**
 * The only thing that touches IndexedDB, which holds this device's copies of pictures: they're
 * far too big for localStorage. Any of these can fail, as when the device is full.
 */
@Service()
export class PictureFiles {
  private db: Promise<IDBDatabase> | null = null;

  async get(id: string): Promise<Blob | null> {
    const bytes = await this.run([BYTES], 'readonly', (tx) =>
      result<ArrayBuffer | undefined>(tx.objectStore(BYTES).get(id)),
    );
    return bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null;
  }

  /** `sentTo`: the household it came from, or null for one added here. */
  async put(id: string, picture: Blob, sentTo: string | null): Promise<void> {
    const bytes = await picture.arrayBuffer();
    await this.run([BYTES, SENT], 'readwrite', (tx) => {
      tx.objectStore(BYTES).put(bytes, id);
      if (sentTo) tx.objectStore(SENT).put(sentTo, id);
    });
  }

  async markSent(id: string, householdId: string): Promise<void> {
    await this.run([SENT], 'readwrite', (tx) => {
      tx.objectStore(SENT).put(householdId, id);
    });
  }

  /** The household's copies of these have gone, or are about to: each is sent again if used. */
  async markUnsent(ids: Iterable<string>): Promise<void> {
    await this.run([SENT], 'readwrite', (tx) => {
      for (const id of ids) tx.objectStore(SENT).delete(id);
    });
  }

  /** Every picture here, with the household it has been sent to, if any. */
  async all(): Promise<Map<string, string | null>> {
    return this.run([BYTES, SENT], 'readonly', async (tx) => {
      const sent = tx.objectStore(SENT);
      const [ids, sentIds, households] = await Promise.all([
        result(tx.objectStore(BYTES).getAllKeys()),
        result(sent.getAllKeys()),
        result<string[]>(sent.getAll()),
      ]);
      const sentTo = new Map(sentIds.map((id, i) => [String(id), households[i]]));
      return new Map(ids.map((id) => [String(id), sentTo.get(String(id)) ?? null]));
    });
  }

  async remove(ids: readonly string[]): Promise<void> {
    await this.run([BYTES, SENT], 'readwrite', (tx) => {
      for (const id of ids) {
        tx.objectStore(BYTES).delete(id);
        tx.objectStore(SENT).delete(id);
      }
    });
  }

  async clear(): Promise<void> {
    await this.run([BYTES, SENT], 'readwrite', (tx) => {
      tx.objectStore(BYTES).clear();
      tx.objectStore(SENT).clear();
    });
  }

  /** Does something in one transaction, and waits for it to be saved. */
  private async run<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => T | Promise<T>,
  ): Promise<T> {
    const tx = await this.begin(stores, mode);
    const saved = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Not saved'));
    });
    const [value] = await Promise.all([work(tx), saved]);
    return value;
  }

  private async begin(stores: string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    try {
      return (await this.open()).transaction(stores, mode);
    } catch {
      // iOS can drop the connection while the app is in the background: once more, with a new one
      this.db = null;
      return (await this.open()).transaction(stores, mode);
    }
  }

  private open(): Promise<IDBDatabase> {
    return (this.db ??= openDb());
  }
}
