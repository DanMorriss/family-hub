/**
 * POST /api/email-address { renew? } → { address }: the household's address for providers'
 * emails, for one of its adults: Postmark's inbound address with the household's secret token
 * after a +, as in abc123+9f2c…@inbound.postmarkapp.com. With renew, a new token, so the old
 * address stops working. Needs POSTMARK_INBOUND_ADDRESS (the Postmark server's
 * inbound address) in the Vercel project's environment.
 *
 * Runs as a Vercel Function. Kept to syntax Node can run directly, so its tests need no build.
 */
import { asCaller, json, rpc } from './_lib/server.ts';

export interface AddressDeps {
  fetch: typeof fetch;
  /** Postmark's inbound address, or undefined when it isn't set up. */
  inbound: string | undefined;
}

const defaultDeps: AddressDeps = {
  fetch: (input, init) => fetch(input, init),
  inbound: process.env['POSTMARK_INBOUND_ADDRESS'],
};

/** The household's address: the token goes after a + in the inbound address's first part. */
export function addressWith(inbound: string | undefined, token: string): string | null {
  const match = inbound?.trim().match(/^([^@+\s]+)@([^@\s]+\.[^@\s]+)$/);
  return match ? `${match[1]}+${token}@${match[2]}` : null;
}

export async function handleAddress(request: Request, deps: AddressDeps): Promise<Response> {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json(401, { error: 'sign-in' });
  if (!addressWith(deps.inbound, 'x')) return json(503, { error: 'not-set-up' });
  let response: Response;
  try {
    // With renew, a new address: the old one stops working
    const body = (await request.json().catch(() => null)) as { renew?: unknown } | null;
    const renew = body?.renew === true;
    // Only an adult gets one: the function refuses anyone else
    response = await rpc(deps.fetch, 'my_bill_email_token', { renew }, asCaller(auth));
  } catch {
    return json(503, { error: 'busy' });
  }
  if (response.status === 401) return json(401, { error: 'sign-in' });
  if (response.status === 400 || response.status === 403) return json(403, { error: 'not-adult' });
  if (!response.ok) return json(503, { error: 'busy' });
  const token: unknown = await response.json().catch(() => null);
  if (typeof token !== 'string' || !/^[a-f0-9]{20,64}$/.test(token)) {
    return json(503, { error: 'busy' });
  }
  return json(200, { address: addressWith(deps.inbound, token) });
}

export function POST(request: Request): Promise<Response> {
  return handleAddress(request, defaultDeps);
}
