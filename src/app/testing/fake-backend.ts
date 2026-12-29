import { Provider } from '@angular/core';
import {
  BACKEND,
  Backend,
  BackendError,
  HouseholdRow,
  SHARING_AVAILABLE,
  SignedInUser,
} from '../sync/backend';
import { FakeSyncServer } from './fake-sync-server';

/** A stand-in for Supabase: sign-in by code, one household, and the sync server's rules. */
export class FakeBackend extends FakeSyncServer implements Backend {
  user: SignedInUser | null = null;
  household: HouseholdRow | null = null;
  /** The code the "email" would carry. */
  readonly code = '123456';
  sentTo: string[] = [];
  failNextSend: string | null = null;
  /** The household's pictures, by id. */
  readonly pictures = new Map<string, Blob>();
  /** As when offline, or on a server without the pictures bucket. */
  failPictures = false;
  private listeners: ((user: SignedInUser | null) => void)[] = [];
  private watchers: (() => void)[] = [];

  protected override isAdult(): boolean {
    const adults = this.household?.adults;
    return !adults || (!!this.user && adults.includes(this.user.email));
  }

  async currentUser() {
    return this.user;
  }
  onUserChange(listener: (user: SignedInUser | null) => void) {
    this.listeners.push(listener);
  }
  async sendCode(email: string) {
    if (this.failNextSend) {
      const code = this.failNextSend;
      this.failNextSend = null;
      throw new BackendError('failed', code);
    }
    this.sentTo.push(email);
  }
  async verifyCode(email: string, code: string) {
    if (code !== this.code)
      throw new BackendError('Token has expired or is invalid', 'otp_expired');
    this.user = { userId: `user-${email}`, email };
    return this.user;
  }
  async signOut() {
    this.user = null;
  }
  async accessToken() {
    return this.user ? `token-for-${this.user.email}` : null;
  }
  async myHousehold() {
    return this.household;
  }
  async createHousehold(name: string) {
    this.household = {
      id: 'household-1',
      name,
      join_code: 'K7PM3QXR',
      members: [this.user!.email],
      adults: [this.user!.email],
    };
    return this.household;
  }
  async joinHousehold(code: string) {
    if (code.replace(/[^A-Za-z0-9]/g, '').toUpperCase() !== 'K7PM3QXR') {
      throw new BackendError('No household has that code');
    }
    this.household = {
      id: 'household-1',
      name: 'Our kitchen',
      join_code: 'K7PM3QXR',
      members: ['partner@example.com', this.user!.email],
      adults: ['partner@example.com'],
    };
    return this.household;
  }
  async setMemberAdult(email: string, adult: boolean) {
    const household = this.household!;
    const adults = (household.adults ?? []).filter((a) => a !== email);
    if (!household.adults?.includes(this.user!.email)) {
      throw new BackendError('Only adults can change this');
    }
    if (!adult && !adults.length) throw new BackendError('A household needs an adult');
    this.household = { ...household, adults: adult ? [...adults, email] : adults };
    return this.household;
  }
  async leaveHousehold() {
    this.household = null;
  }
  async uploadPicture(_householdId: string, id: string, picture: Blob) {
    this.checkPictures();
    this.pictures.set(id, picture);
  }
  async downloadPicture(_householdId: string, id: string) {
    this.checkPictures();
    const picture = this.pictures.get(id);
    if (!picture) throw new BackendError('Object not found');
    return picture;
  }
  async listPictures() {
    this.checkPictures();
    return [...this.pictures.keys()];
  }
  async unusedPictures(ids: readonly string[]) {
    this.checkPictures();
    const { records } = await this.pull(0, Infinity);
    const live = JSON.stringify(records.filter((r) => !r.deleted_at));
    return ids.filter((id) => !live.includes(id));
  }
  async removePictures(_householdId: string, ids: readonly string[]) {
    this.checkPictures();
    ids.forEach((id) => this.pictures.delete(id));
  }
  private checkPictures() {
    if (!this.household || this.failPictures) throw new BackendError('Bucket not found');
  }
  watch(_householdId: string, onChange: () => void) {
    this.watchers.push(onChange);
    return () => (this.watchers = this.watchers.filter((w) => w !== onChange));
  }

  /** Another device changed something: tells the watchers, as Supabase Realtime would. */
  notifyChange() {
    this.watchers.forEach((w) => w());
  }

  /** Someone signing in elsewhere in the app, e.g. by the email's link. */
  signInAs(email: string) {
    this.user = { userId: `user-${email}`, email };
    this.listeners.forEach((l) => l(this.user));
  }
}

export function provideFakeBackend(backend: FakeBackend): Provider[] {
  return [
    { provide: BACKEND, useValue: () => Promise.resolve(backend) },
    { provide: SHARING_AVAILABLE, useValue: true },
  ];
}
