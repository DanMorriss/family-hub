import { InjectionToken } from '@angular/core';
import { SyncServer } from './sync-once';

/**
 * The Meal Planner's Supabase project, in Europe. The publishable key is meant to be in the
 * app: what each account can reach is set on the server (row-level security, in
 * supabase/schema.sql). The secret key never goes in the app. Until these are filled in,
 * sharing says it isn't set up, and the app works on this device only.
 */
export const SUPABASE_URL: string = 'https://ubpublkmnbojitxxipls.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY: string = 'sb_publishable_ohIq5d7bnhpTvI7_3-Dm0g_JxXb0cwW';

const backendConfigured = () => SUPABASE_URL !== '' && SUPABASE_PUBLISHABLE_KEY !== '';

/** Whether sharing can be offered: the project above is filled in. Tests set it. */
export const SHARING_AVAILABLE = new InjectionToken<boolean>('SHARING_AVAILABLE', {
  providedIn: 'root',
  factory: backendConfigured,
});

/** Where Supabase keeps the sign-in on this device. */
export const AUTH_STORAGE_KEY = 'meal-planner:auth';

/** Where an email's sign-in link comes back to. */
export const SIGN_IN_PATH = '/sharing';

export interface SignedInUser {
  userId: string;
  email: string;
}

/** As my_household() and the other household functions give it. */
export interface HouseholdRow {
  id: string;
  name: string;
  join_code: string;
  members: string[];
}

/** An error from Supabase, with its code where it has one (e.g. over_email_send_rate_limit). */
export class BackendError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** What the app needs from the server: sign-in, households and sync. Tests use a fake. */
export interface Backend extends SyncServer {
  currentUser(): Promise<SignedInUser | null>;
  onUserChange(listener: (user: SignedInUser | null) => void): void;
  sendCode(email: string, redirectTo: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<SignedInUser>;
  signOut(): Promise<void>;
  /** Proves who's signed in to this app's own server functions (e.g. recipe import). */
  accessToken(): Promise<string | null>;
  myHousehold(): Promise<HouseholdRow | null>;
  createHousehold(name: string): Promise<HouseholdRow>;
  joinHousehold(code: string): Promise<HouseholdRow>;
  leaveHousehold(): Promise<void>;
  /** Calls back whenever one of the household's records changes; gives a way to stop. */
  watch(householdId: string, onChange: () => void): () => void;
}

/**
 * Gives the backend, loading Supabase's code only when it's first needed (a device that has
 * signed in, or someone signing in), so it stays out of the app's first load.
 */
export const BACKEND = new InjectionToken<() => Promise<Backend>>('BACKEND', {
  providedIn: 'root',
  factory: () => {
    let backend: Promise<Backend> | null = null;
    return () =>
      (backend ??= import('./supabase-backend')
        .then((m) => m.createSupabaseBackend())
        .catch((error: unknown) => {
          // Offline, say: try again next time
          backend = null;
          throw error;
        }));
  },
});
