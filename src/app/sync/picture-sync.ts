import { Service, effect, inject, untracked } from '@angular/core';
import { LocalRecords } from '../core/local-records';
import { Picture } from '../core/models';
import { PictureFiles } from '../core/picture-files';
import { PictureStore } from '../core/picture-store';
import { StorageService } from '../core/storage.service';
import { AccountService } from './account.service';
import { BACKEND, Backend } from './backend';

const DAY_MS = 24 * 60 * 60_000;
/**
 * How long a picture is kept once nothing uses it, so that Undo, or a change from a device that
 * has been offline, can bring it back.
 */
export const KEEP_UNUSED_MS = 30 * DAY_MS;
/**
 * Not looked for this long, a device can't tell whether something was in use meanwhile, so it
 * starts counting again.
 */
const TRUST_MS = 7 * DAY_MS;
/** The most the server checks at once (unused_pictures() in supabase/schema.sql). */
const DELETE_AT_ONCE = 100;
/** After a round with some still to send or fetch: one just added elsewhere may be on its way. */
const RETRY_MS = [5000, 20_000, 60_000, 300_000];
const AT_ONCE = 4;
/** A picture's id is part of its address on the server, so it must look like one. */
const PICTURE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Does `work` for each id, a few at a time; whether all of it worked. */
async function forEach(ids: string[], work: (id: string) => Promise<void>): Promise<boolean> {
  let ok = true;
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    const results = await Promise.allSettled(ids.slice(i, i + AT_ONCE).map(work));
    ok &&= results.every((r) => r.status === 'fulfilled');
  }
  return ok;
}

/**
 * Sends the pictures added here to the household, and fetches those added elsewhere, after each
 * sync of the records that say which they are (sync.service.ts). It never holds that up, or
 * makes it fail. Pictures nothing uses any more go after a while, here and on the server.
 */
@Service()
export class PictureSync {
  private readonly account = inject(AccountService);
  private readonly local = inject(LocalRecords);
  private readonly files = inject(PictureFiles);
  private readonly pictures = inject(PictureStore);
  private readonly getBackend = inject(BACKEND);
  private readonly storage = inject(StorageService);

  /** The pictures nothing uses, and when this device first noticed. */
  private readonly unusedSince = this.storage.persisted<Record<string, number>>(
    'pictures-unused',
    {},
  );
  private readonly tidiedAt = this.storage.persisted('pictures-tidied', 0);
  private running: Promise<void> | null = null;
  private sending: Promise<boolean> = Promise.resolve(true);
  private runAgain = false;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Not in a household, there's only this device to tidy
    effect(() => {
      if (this.account.state() !== 'signed-out') return;
      untracked(() => void this.tidy(null).catch(() => undefined));
    });
  }

  /** Once the records are in step. Trying again after a failure starts afresh. */
  sync(): Promise<void> {
    this.retries = 0;
    return this.round();
  }

  /**
   * Sends what's waiting, after any send that's running, which may have started before the
   * latest picture was added; whether everything here has now been sent.
   */
  send(): Promise<boolean> {
    this.sending = this.sending.then(() => this.sendAll()).catch(() => false);
    return this.sending;
  }

  private round(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) {
      this.runAgain = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (!this.runAgain) return;
      this.runAgain = false;
      void this.round();
    });
    return this.running;
  }

  private async run(): Promise<void> {
    const household = this.householdId();
    if (!household) return;
    let done = false;
    try {
      const sent = await this.send();
      const backend = await this.getBackend();
      const fetched = await this.fetchAll(backend, household);
      done = sent && fetched;
      if (this.householdId() === household) await this.tidy({ backend, household });
    } catch {
      // Tried again at the next sync, if not before
    }
    if (done || this.householdId() !== household || this.retries >= RETRY_MS.length) return;
    this.timer = setTimeout(() => void this.round(), RETRY_MS[this.retries++]);
  }

  private householdId(): string | null {
    return this.account.household()?.id ?? null;
  }

  /** The pictures the household's records show. */
  private used(): string[] {
    const items = (['recipe', 'place'] as const).flatMap((kind) =>
      this.local.collection<{ picture?: Picture | null }>(kind).items(),
    );
    return [...new Set(items.map((item) => item.picture?.id ?? ''))].filter((id) =>
      PICTURE_ID.test(id),
    );
  }

  private async sendAll(): Promise<boolean> {
    const used = this.used();
    if (!used.length) return true;
    const here = await this.files.all();
    const household = this.householdId();
    // Its household not known, as when offline: whether any was never sent at all
    if (!household) return used.every((id) => here.get(id) !== null);
    const waiting = used.filter((id) => here.has(id) && here.get(id) !== household);
    if (!waiting.length) return true;
    const backend = await this.getBackend();
    return forEach(waiting, async (id) => {
      const picture = await this.files.get(id);
      if (!picture || this.householdId() !== household) return;
      await backend.uploadPicture(household, id, picture);
      if (this.householdId() === household) await this.files.markSent(id, household);
    });
  }

  private async fetchAll(backend: Backend, household: string): Promise<boolean> {
    // If what's here can't be read, what can be fetched still shows
    const here = await this.files.all().catch(() => new Map<string, string | null>());
    const missing = this.used().filter((id) => !here.has(id) && !this.pictures.isShown(id));
    return forEach(missing, async (id) => {
      const picture = await backend.downloadPicture(household, id);
      if (this.householdId() !== household) return;
      await this.pictures.received(id, picture, household);
      // Signed out while it was being kept
      if (this.householdId() !== household) await this.pictures.remove([id]);
    });
  }

  /**
   * Once a day, looks for pictures nothing has used for KEEP_UNUSED_MS, and deletes them. A
   * picture is in use if any record so much as mentions it, so that this doesn't delete those a
   * later version keeps in some other way; and only an adult's device looks on the server, as
   * no one else has every record. The server checks too. A picture that should be on the server
   * and isn't is sent again.
   */
  private async tidy(on: { backend: Backend; household: string } | null): Promise<void> {
    const now = this.local.now();
    if (now - this.tidiedAt.value() < DAY_MS) return;
    const server = on && this.account.adult() ? on : null;
    const onServer = server ? await server.backend.listPictures(server.household) : [];
    const here = await this.files.all();
    if (this.householdId() !== (on?.household ?? null)) return;

    if (server) {
      const lost = this.used().filter(
        (id) => here.get(id) === server.household && !onServer.includes(id),
      );
      await this.files.markUnsent(lost);
      if (lost.length) void this.send();
    }

    const records = JSON.stringify(this.local.all().map((c) => c.items()));
    const before = now - this.tidiedAt.value() > TRUST_MS ? {} : this.unusedSince.value();
    const since: Record<string, number> = {};
    for (const id of new Set([...onServer, ...here.keys()])) {
      if (!records.includes(id)) since[id] = before[id] ?? now;
    }
    // Any more go another day
    let expired = Object.keys(since)
      .filter((id) => now - since[id] >= KEEP_UNUSED_MS)
      .slice(0, DELETE_AT_ONCE);
    if (server && expired.length) {
      expired = await server.backend.unusedPictures(expired);
      const gone = onServer.filter((id) => expired.includes(id));
      if (gone.length) await server.backend.removePictures(server.household, gone);
    }
    await this.pictures.remove(expired);
    expired.forEach((id) => delete since[id]);
    this.unusedSince.set(since);
    this.tidiedAt.set(now);
  }
}
