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
