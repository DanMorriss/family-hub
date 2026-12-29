import { DOCUMENT, Service, computed, effect, inject, signal, untracked } from '@angular/core';
import { LocalRecords } from '../core/local-records';
import { PictureFiles } from '../core/picture-files';
import { PictureStore } from '../core/picture-store';
import { StorageService } from '../core/storage.service';
import {
  AUTH_STORAGE_KEY,
  BACKEND,
  Backend,
  HouseholdRow,
  SIGN_IN_PATH,
  SHARING_AVAILABLE,
  SignedInUser,
} from './backend';

export type SignInState = 'checking' | 'signed-out' | 'signed-in';

export interface Household {
  id: string;
  name: string;
  /** e.g. K7PM3QXR */
  joinCode: string;
  /** Members' email addresses, in the order they joined. */
  members: string[];
  /** The members who are adults, and see the bills. */
  adults: string[];
}

const toHousehold = (row: HouseholdRow): Household => ({
  id: row.id,
  name: row.name,
  joinCode: row.join_code,
  members: row.members,
  // A server not yet updated has no adults: everyone sees everything, as before
  adults: row.adults ?? row.members,
});

/** Who's signed in on this device, and their household. */
@Service()
export class AccountService {
  private readonly getBackend = inject(BACKEND);
  private readonly document = inject(DOCUMENT);
  private readonly local = inject(LocalRecords);
  private readonly storage = inject(StorageService);
  private readonly pictures = inject(PictureStore);
  private readonly pictureFiles = inject(PictureFiles);
  private listening = false;

  readonly configured = inject(SHARING_AVAILABLE);
  readonly state = signal<SignInState>('signed-out');
  readonly user = signal<SignedInUser | null>(null);
  /** undefined while it's being looked up (or couldn't be), null when not in one. */
  readonly household = signal<Household | null | undefined>(undefined);
  readonly householdFailed = signal(false);

  /** Whether each account signed in here was an adult when last looked up, by user id. */
  private readonly lastAdult = this.storage.persisted<Record<string, boolean>>('adult', {});

  /**
   * Whether this device is an adult's, and so has the bills: yes, unless it's in a household
   * that says otherwise. While the household is being looked up (or can't be, offline), as it
   * was last time. Not signed in, the bills are this device's own.
   */
  readonly adult = computed(() => {
    const household = this.household();
    const user = this.user();
    if (household) return household.adults.includes(user?.email ?? '');
    if (household === undefined && user) return this.lastAdult.value()[user.userId] ?? true;
    return true;
  });

  constructor() {
    effect(() => {
      const household = this.household();
      const user = this.user();
      const adult = this.adult();
      if (!household || !user) return;
      untracked(() => {
        if (this.lastAdult.value()[user.userId] !== adult) {
          this.lastAdult.update((all) => ({ ...all, [user.userId]: adult }));
        }
        // Made a child, by another adult or by joining: the household's bills leave this device
        if (!adult) this.local.clearAdultKinds();
      });
    });
  }

  /**
   * At start-up. Loads Supabase only on a device that has signed in before, or that's coming
   * back from an email's sign-in link; anyone else stays signed out without loading it.
   */
  start(): void {
    if (!this.configured) return;
    const hash = this.document.location.hash;
    const returning = hash.includes('access_token=') || hash.includes('error_description=');
    if (!this.storage.hasOtherKey(AUTH_STORAGE_KEY) && !returning) return;
    this.state.set('checking');
    this.connect()
      .then((backend) => backend.currentUser())
      .then((user) => this.setUser(user))
      .catch(() => this.state.set('signed-out'));
  }

  async sendCode(email: string): Promise<void> {
    const backend = await this.connect();
    await backend.sendCode(email, this.document.location.origin + SIGN_IN_PATH);
  }

  async verifyCode(email: string, code: string): Promise<void> {
    const backend = await this.connect();
    this.setUser(await backend.verifyCode(email, code));
  }

  /** For this app's own server functions; null when not signed in. */
  async accessToken(): Promise<string | null> {
    if (this.state() !== 'signed-in') return null;
    return (await this.connect()).accessToken();
  }

  async refreshHousehold(): Promise<void> {
    // Signed out meanwhile, by a sync that was running, say: whatever comes back is too late
    const userId = this.user()?.userId;
    const tooLate = () => !userId || this.user()?.userId !== userId;
    if (tooLate()) return;
    this.householdFailed.set(false);
    try {
      const row = await (await this.connect()).myHousehold();
      if (tooLate()) return;
      this.household.set(row ? toHousehold(row) : null);
    } catch {
      if (!tooLate()) this.householdFailed.set(true);
    }
  }

  async createHousehold(name: string): Promise<void> {
    const row = await (await this.connect()).createHousehold(name);
    this.joined(row);
  }

  async joinHousehold(code: string): Promise<void> {
    const row = await (await this.connect()).joinHousehold(code);
    this.joined(row);
  }

  /** Makes someone in the household an adult, or not. */
  async setMemberAdult(email: string, adult: boolean): Promise<void> {
    const row = await (await this.connect()).setMemberAdult(email, adult);
    this.household.set(toHousehold(row));
  }

  /** Leaves, and the household's data leaves this device. Sync first (SyncService.syncNow). */
  async leaveHousehold(): Promise<void> {
    const backend = await this.connect();
    await this.removeLastPictures(backend);
    await backend.leaveHousehold();
    this.household.set(null);
    this.local.clearAll();
    await this.pictures.clear();
  }

  /** Signs this device out, and the household's data leaves it. Sync first. */
  async signOut(): Promise<void> {
    await (await this.connect()).signOut();
    this.setUser(null);
    this.local.clearAll();
    await this.pictures.clear();
  }

  /**
   * The last one out deletes the household, but the server can't delete its pictures along with
   * it, and no one could once it has gone. Failing at this (a server without pictures, say)
   * doesn't stop them leaving.
   */
  private async removeLastPictures(backend: Backend): Promise<void> {
    try {
      const row = await backend.myHousehold();
      if (row?.members.length !== 1) return;
      // First, in case leaving fails, or this does part way: they're sent again
      await this.pictureFiles.markUnsent((await this.pictureFiles.all()).keys());
      await backend.removePictures(row.id, await backend.listPictures(row.id));
    } catch (error) {
      console.error("Could not delete the household's pictures", error);
    }
  }

  /** What was on this device is merged into the household at the next sync. */
  private joined(row: HouseholdRow): void {
    this.local.markAllPending();
    this.household.set(toHousehold(row));
  }

  private async connect(): Promise<Backend> {
    const backend = await this.getBackend();
    if (!this.listening) {
      this.listening = true;
      // Signing in by the email's link, or the sign-in ending (e.g. it couldn't be renewed)
      backend.onUserChange((user) => this.setUser(user));
    }
    return backend;
  }

  private setUser(user: SignedInUser | null): void {
    if (!user) {
      this.user.set(null);
      this.state.set('signed-out');
      this.household.set(undefined);
      return;
    }
    const isNew = this.user()?.userId !== user.userId;
    this.user.set(user);
    this.state.set('signed-in');
    if (isNew) {
      this.household.set(undefined);
      void this.refreshHousehold();
    }
  }
}
