/** What the app's server functions share. Vercel doesn't serve files in a folder named _lib. */

import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/app/sync/supabase-project.ts';

/** A refusal to send back as { error: code } with this status. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * Lets through only someone signed in who is in a household, asking Supabase with their own
 * token. Sign-ups are off (invite only), but this checks household membership anyway, as what
 * the functions do costs money.
 * Returns the answer to send instead, or null to go ahead.
 */
/** Calls a function in supabase/schema.sql through Supabase's REST API. Throws if it can't be reached. */
export function rpc(
  fetcher: typeof fetch,
  name: string,
  body: unknown,
  auth: { apikey: string; authorization?: string },
): Promise<Response> {
  return fetcher(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: auth.apikey,
      ...(auth.authorization ? { authorization: auth.authorization } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
}

/** The headers to call Supabase as the signed-in person whose request this is. */
export const asCaller = (authorization: string) => ({
  apikey: SUPABASE_PUBLISHABLE_KEY,
  authorization,
});

export async function refuseNonMembers(
  request: Request,
  fetcher: typeof fetch,
): Promise<Response | null> {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json(401, { error: 'sign-in' });
  let response: Response;
  try {
    response = await rpc(fetcher, 'my_household_id', {}, asCaller(auth));
  } catch {
    return json(503, { error: 'busy' });
  }
  if (response.status === 401 || response.status === 403) return json(401, { error: 'sign-in' });
  if (!response.ok) return json(503, { error: 'busy' });
  const householdId: unknown = await response.json().catch(() => null);
  return typeof householdId === 'string' ? null : json(403, { error: 'no-household' });
}
