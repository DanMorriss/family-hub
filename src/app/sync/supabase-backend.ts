import { User, createClient } from '@supabase/supabase-js';
import { AUTH_STORAGE_KEY, Backend, BackendError, HouseholdRow, SignedInUser } from './backend';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './supabase-project';
import { PullPage } from './sync-once';

/** The private bucket of households' pictures, made by supabase/schema.sql. */
const PICTURES = 'pictures';
/** The most pictures Supabase lists or removes at once. */
const PICTURE_PAGE = 1000;
const picturePath = (householdId: string, id: string) => `${householdId}/${id}.jpg`;

/** The real backend: Supabase's client, loaded on demand by BACKEND (backend.ts). */
export function createSupabaseBackend(): Backend {
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storageKey: AUTH_STORAGE_KEY,
      // The link's tokens come back in the address, so a link opened in another browser on
      // the phone signs that browser in (the code is for an app added to the Home Screen,
      // which keeps its storage apart from Safari's, where email links open)
      flowType: 'implicit',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  const toUser = (user: User | null | undefined): SignedInUser | null =>
    user ? { userId: user.id, email: user.email ?? '' } : null;

  const fail = (error: { message: string; code?: string }): never => {
    throw new BackendError(error.message, error.code);
  };

  const rpc = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) fail(error);
    return data as T;
  };

  const pictures = () => client.storage.from(PICTURES);

  return {
    async currentUser() {
      const { data } = await client.auth.getSession();
      return toUser(data.session?.user);
    },
    onUserChange(listener) {
      client.auth.onAuthStateChange((_event, session) => listener(toUser(session?.user)));
    },
    async sendCode(email, redirectTo) {
      const { error } = await client.auth.signInWithOtp({
        email,
        // Invite-only: only people already added in Supabase can sign in (README: Inviting people)
        options: { emailRedirectTo: redirectTo, shouldCreateUser: false },
      });
      if (error) fail(error);
    },
    async verifyCode(email, code) {
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error) fail(error);
      const user = toUser(data.user);
      if (!user) throw new BackendError('No user');
      return user;
    },
    async signOut() {
      await client.auth.signOut({ scope: 'local' });
    },
    async accessToken() {
      // Renews it first if it has run out
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    myHousehold: () => rpc<HouseholdRow | null>('my_household'),
    createHousehold: (name) => rpc<HouseholdRow>('create_household', { household_name: name }),
    joinHousehold: (code) => rpc<HouseholdRow>('join_household', { code }),
    setMemberAdult: (email, adult) =>
      rpc<HouseholdRow>('set_member_adult', { member_email: email, make_adult: adult }),
    leaveHousehold: () => rpc<void>('leave_household'),
    pull: (after, pageSize) => rpc<PullPage>('pull_records', { after, page_size: pageSize }),
    push: (changes) => rpc<number>('push_records', { changes }),
    async uploadPicture(householdId, id, picture) {
      const { error } = await pictures().upload(picturePath(householdId, id), picture, {
        contentType: 'image/jpeg',
      });
      // 409: sent before, by this device or another
      if (error && error.statusCode !== '409') throw new BackendError(error.message);
    },
    async downloadPicture(householdId, id) {
      const { data, error } = await pictures().download(picturePath(householdId, id));
      if (error) throw new BackendError(error.message);
      return data;
    },
    async listPictures(householdId) {
      const ids: string[] = [];
      for (;;) {
        const { data, error } = await pictures().list(householdId, {
          limit: PICTURE_PAGE,
          offset: ids.length,
        });
        if (error) throw new BackendError(error.message);
        ids.push(...data.map((file) => file.name.replace(/\.jpg$/, '')));
        if (data.length < PICTURE_PAGE) return ids;
      }
    },
    unusedPictures: (ids) => rpc<string[]>('unused_pictures', { ids }),
    async removePictures(householdId, ids) {
      for (let i = 0; i < ids.length; i += PICTURE_PAGE) {
        const page = ids.slice(i, i + PICTURE_PAGE);
        const { error } = await pictures().remove(page.map((id) => picturePath(householdId, id)));
        if (error) throw new BackendError(error.message);
      }
    },
    watch(householdId, onChange) {
      const channel = client
        .channel(`records:${householdId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'records',
            filter: `household_id=eq.${householdId}`,
          },
          () => onChange(),
        )
        .subscribe();
      return () => void client.removeChannel(channel);
    },
  };
}
