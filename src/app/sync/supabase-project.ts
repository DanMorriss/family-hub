/**
 * The Meal Planner's Supabase project, in Europe, for the app and the server functions in api/.
 * The publishable key is meant to be public: what each account can reach is set on the server
 * (row-level security, in supabase/schema.sql). The secret key never goes in the app. Plain
 * values only, with no imports, so the server functions can use this file directly. The
 * Content-Security-Policy in vercel.json must allow this address too (api-tests/headers.test.ts).
 */
export const SUPABASE_URL: string = 'https://ubpublkmnbojitxxipls.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY: string = 'sb_publishable_ohIq5d7bnhpTvI7_3-Dm0g_JxXb0cwW';
