import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ImportDeps,
  checkUrl,
  handleImport,
  isPrivateAddress,
  recipeBlocks,
} from '../api/import-recipe.ts';

const RECIPE = { '@context': 'https://schema.org', '@type': 'Recipe', name: 'Dal' };
const page = (body: string) =>
  `<html><head><script type="application/ld+json">${body}</script></head></html>`;

/** A pretend internet: Supabase says which household the caller is in, and sites answer by URL. */
function fakeDeps(sites: Record<string, () => Response>, addresses = ['93.184.216.34']) {
  const fetched: string[] = [];
  const deps: ImportDeps = {
    lookup: async () => addresses,
    fetch: async (input) => {
      const url = String(input);
      if (url.endsWith('/rpc/my_household_id')) return Response.json('household-1');
      fetched.push(url);
      const site = sites[url];
      return site ? site() : new Response('', { status: 404 });
    },
  };
  return { deps, fetched };
}

const html = (body: string) =>
  new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

function request(url: unknown, token = 'Bearer good') {
  return new Request('https://app.example/api/import-recipe', {
    method: 'POST',
    headers: { authorization: token, 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
}

describe('isPrivateAddress', () => {
  it('refuses addresses inside a network', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ]) {
      assert.equal(isPrivateAddress(ip), true, ip);
    }
  });

  it('allows public ones', () => {
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::6810:84e5']) {
      assert.equal(isPrivateAddress(ip), false, ip);
    }
  });
});

describe('checkUrl', () => {
  const { deps } = fakeDeps({});
  const refused = async (url: string, d = deps) =>
    assert.rejects(checkUrl(url, d), { code: 'bad-url' }, url);

  it('refuses other schemes, ports, sign-ins and local names', async () => {
    await refused('file:///etc/passwd');
    await refused('ftp://example.com/');
    await refused('https://example.com:8080/');
    await refused('https://user:pw@example.com/');
    await refused('http://localhost/');
    await refused('http://printer.local/');
    await refused('http://169.254.169.254/latest/meta-data/');
    await refused('http://[::1]/');
    await refused('not a url');
  });

  it('refuses a name that resolves inside a network', async () => {
    await refused('https://sneaky.example/', fakeDeps({}, ['93.184.216.34', '10.0.0.5']).deps);
  });

  it('allows a public page', async () => {
    assert.equal(
      (await checkUrl('https://www.example.com/recipe', deps)).hostname,
      'www.example.com',
    );
  });
});

describe('recipeBlocks', () => {
  it('finds a Recipe at the top, in an array or in a @graph', () => {
    assert.equal(recipeBlocks(page(JSON.stringify(RECIPE))).length, 1);
    assert.equal(recipeBlocks(page(JSON.stringify([{ '@type': 'WebPage' }, RECIPE]))).length, 1);
    const graph = { '@graph': [{ '@type': 'Organization' }, { ...RECIPE, '@type': ['Recipe'] }] };
    assert.equal(recipeBlocks(page(JSON.stringify(graph))).length, 1);
  });

  it('skips other blocks and broken JSON', () => {
    const both = page('{ not json') + page(JSON.stringify({ '@type': 'Article' }));
    assert.equal(recipeBlocks(both).length, 0);
  });
});

describe('handleImport', () => {
  it('returns the recipe data from the page', async () => {
    const { deps } = fakeDeps({
      'https://food.example/dal': () => html(page(JSON.stringify(RECIPE))),
    });
    const response = await handleImport(request('https://food.example/dal'), deps);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { url: 'https://food.example/dal', data: [RECIPE] });
  });

  it('needs someone signed in, and checks with Supabase', async () => {
    const { deps, fetched } = fakeDeps({});
    deps.fetch = async () => new Response('', { status: 401 });
    assert.equal((await handleImport(request('https://food.example/', ''), deps)).status, 401);
    assert.equal((await handleImport(request('https://food.example/'), deps)).status, 401);
    assert.deepEqual(fetched, []);
  });

  it('follows a redirect, checking where it leads', async () => {
    const moved = (to: string) => () =>
      new Response('', { status: 301, headers: { location: to } });
    const { deps, fetched } = fakeDeps({
      'https://food.example/old': moved('/new'),
      'https://food.example/new': () => html(page(JSON.stringify(RECIPE))),
      'https://food.example/sneaky': moved('http://127.0.0.1/admin'),
    });
    assert.equal((await handleImport(request('https://food.example/old'), deps)).status, 200);
    const sneaky = await handleImport(request('https://food.example/sneaky'), deps);
    assert.equal(sneaky.status, 400);
    assert.ok(!fetched.some((url) => url.includes('127.0.0.1')));
  });

  it('says when a page has no recipe, is not a page, or refuses', async () => {
    const { deps } = fakeDeps({
      'https://food.example/blog': () => html('<html><p>No recipe here</p></html>'),
      'https://food.example/photo.jpg': () =>
        new Response('', { status: 200, headers: { 'content-type': 'image/jpeg' } }),
      'https://food.example/blocked': () => new Response('', { status: 403 }),
    });
    const error = async (url: unknown) =>
      (await (await handleImport(request(url), deps)).json()).error;
    assert.equal(await error('https://food.example/blog'), 'no-recipe');
    assert.equal(await error('https://food.example/photo.jpg'), 'not-a-page');
    assert.equal(await error('https://food.example/blocked'), 'site-refused');
    assert.equal(await error(42), 'bad-url');
  });
});
