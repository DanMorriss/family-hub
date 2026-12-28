/**
 * POST /api/find-place { query } → { places }: looks a place, town or postcode up on
 * OpenStreetMap's Nominatim for a signed-in member of a household, and returns what it says.
 * The app reads the places out of it (src/app/core/found-place.ts).
 *
 * Nominatim is run on donations, and its rules (https://operations.osmfoundation.org/policies/
 * nominatim/) are why this asks at most once a second, only when someone presses Search (never
 * as they type), remembers answers and says which app it is. PLACE_SEARCH_URL, in the Vercel
 * project's environment, moves to another Nominatim server without a new version of the app.
 *
 * Runs as a Vercel Function. Kept to syntax Node can run directly, so its tests need no build.
 */
import { json, refuseNonMembers } from './_lib/server.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const SPACING_MS = 1100;
/** Longer than this in the queue, and it's better to say so. */
const MAX_WAIT_MS = 5000;
const MAX_REMEMBERED = 200;

export interface FindDeps {
  fetch: typeof fetch;
  now: () => number;
  wait: (ms: number) => Promise<void>;
  /** Another Nominatim server's search address, if set. */
  searchUrl: string | undefined;
}

const defaultDeps: FindDeps = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  searchUrl: process.env['PLACE_SEARCH_URL'],
};

/** Answers searches, spacing them out and remembering them for as long as the function runs. */
export function placeFinder(deps: FindDeps): (request: Request) => Promise<Response> {
  const remembered = new Map<string, unknown[]>();
  let nextAt = 0;

  async function search(query: string): Promise<Response> {
    const key = query.toLowerCase();
    const known = remembered.get(key);
    if (known) return json(200, { places: known });

    const now = deps.now();
    const at = Math.max(now, nextAt);
    if (at - now > MAX_WAIT_MS) return json(503, { error: 'busy' });
    nextAt = at + SPACING_MS;
    if (at > now) await deps.wait(at - now);

    const url = new URL(deps.searchUrl || NOMINATIM);
    url.search = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
    }).toString();
    const response = await deps.fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { 'user-agent': 'FamilyHub/1.0', 'accept-language': 'en-GB,en' },
    });
    if (!response.ok) return json(503, { error: 'busy' });
    const places: unknown = await response.json();
    if (!Array.isArray(places)) return json(503, { error: 'busy' });

    const oldest = remembered.keys().next();
    if (remembered.size >= MAX_REMEMBERED && !oldest.done) remembered.delete(oldest.value);
    remembered.set(key, places);
    return json(200, { places });
  }

  return async (request) => {
    const refused = await refuseNonMembers(request, deps.fetch);
    if (refused) return refused;
    const body = (await request.json().catch(() => null)) as { query?: unknown } | null;
    const query = typeof body?.query === 'string' ? body.query.trim().replace(/\s+/g, ' ') : '';
    if (query.length < 2 || query.length > 200) return json(400, { error: 'bad-query' });
    try {
      return await search(query);
    } catch {
      return json(503, { error: 'busy' });
    }
  };
}

const find = placeFinder(defaultDeps);

export function POST(request: Request): Promise<Response> {
  return find(request);
}
