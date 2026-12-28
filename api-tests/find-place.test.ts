import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type FindDeps, placeFinder } from '../api/find-place.ts';

const YORK = [{ name: 'York', lat: '53.95', lon: '-1.08' }];

/** A stand-in for Supabase ("Bearer member" is in a household) and Nominatim, with a clock. */
function setUp(changes: Partial<FindDeps> = {}, answer = () => Response.json(YORK)) {
  const searches: { url: URL; headers: Headers }[] = [];
  const waits: number[] = [];
  const deps: FindDeps = {
    now: () => 1000,
    wait: async (ms) => void waits.push(ms),
    searchUrl: undefined,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      if (url.pathname.endsWith('/my_household_id')) {
        const member = headers.get('authorization') === 'Bearer member';
        return Response.json(member ? 'household-1' : null);
      }
      searches.push({ url, headers });
      return answer();
    },
    ...changes,
  };
  const find = placeFinder(deps);
  const ask = (query: unknown, token: string | null = 'Bearer member') =>
    find(
      new Request('https://app.example/api/find-place', {
        method: 'POST',
        headers: token ? { authorization: token } : {},
        body: JSON.stringify({ query }),
      }),
    );
  return { ask, searches, waits };
}

describe('find-place', () => {
  it('searches Nominatim, saying which app it is, and returns what it found', async () => {
    const { ask, searches } = setUp();
    const response = await ask('  York   Minster ');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { places: YORK });
    assert.equal(searches[0].url.host, 'nominatim.openstreetmap.org');
    assert.equal(searches[0].url.searchParams.get('q'), 'York Minster');
    assert.match(searches[0].headers.get('user-agent') ?? '', /^FamilyHub\//);
    // Whoever is signed in stays between the app and Supabase
    assert.equal(searches[0].headers.get('authorization'), null);
  });

  it('refuses anyone signed out or in no household, without searching', async () => {
    const { ask, searches } = setUp();
    assert.equal((await ask('York', null)).status, 401);
    assert.equal((await ask('York', 'Bearer stranger')).status, 403);
    assert.equal(searches.length, 0);
  });

  it('refuses a query too short, too long or missing', async () => {
    const { ask, searches } = setUp();
    for (const query of [' a ', 'a'.repeat(201), undefined, 42]) {
      assert.equal((await ask(query)).status, 400);
    }
    assert.equal(searches.length, 0);
  });

  it("remembers answers, and doesn't ask more than once a second", async () => {
    const { ask, searches, waits } = setUp();
    await ask('York');
    await ask('york');
    assert.equal(searches.length, 1);
    assert.deepEqual(waits, []);
    await ask('Leeds');
    assert.equal(searches.length, 2);
    assert.deepEqual(waits, [1100]);
  });

  it('says it is busy rather than queueing for long', async () => {
    const { ask, searches } = setUp();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await ask(`Town ${i}`)).status);
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 503, 503]);
    assert.equal(searches.length, 5);
  });

  it('says it is busy when Nominatim refuses, fails or makes no sense, and forgets that', async () => {
    const answers = [
      () => new Response('', { status: 429 }),
      () => new Response('<html>'),
      () => Response.json({ error: 'no' }),
      () => Response.json(YORK),
    ];
    const { ask } = setUp({}, () => answers.shift()!());
    for (const status of [503, 503, 503, 200]) assert.equal((await ask('York')).status, status);
  });

  it('can be moved to another Nominatim server', async () => {
    const { ask, searches } = setUp({ searchUrl: 'https://places.example/search' });
    await ask('York');
    assert.equal(searches[0].url.host, 'places.example');
  });
});
