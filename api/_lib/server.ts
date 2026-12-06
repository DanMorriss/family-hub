/** What the app's server functions share. Vercel doesn't serve files in a folder named _lib. */

// The same public project details as src/app/sync/backend.ts
const SUPABASE_URL = 'https://ubpublkmnbojitxxipls.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ohIq5d7bnhpTvI7_3-Dm0g_JxXb0cwW';

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * Lets through only someone signed in who is in a household, asking Supabase with their own
 * token. Anyone can sign up, so a sign-in alone isn't enough to use what costs money.
 * Returns the answer to send instead, or null to go ahead.
 */
export async function refuseNonMembers(
  request: Request,
  fetcher: typeof fetch,
): Promise<Response | null> {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json(401, { error: 'sign-in' });
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/rest/v1/rpc/my_household_id`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: auth,
        'content-type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return json(503, { error: 'busy' });
  }
  if (response.status === 401 || response.status === 403) return json(401, { error: 'sign-in' });
  if (!response.ok) return json(503, { error: 'busy' });
  const householdId: unknown = await response.json().catch(() => null);
  return typeof householdId === 'string' ? null : json(403, { error: 'no-household' });
}
