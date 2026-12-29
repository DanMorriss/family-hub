import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { TILE_URL } from '../src/app/features/days-out/map-tiles.ts';
import { SUPABASE_URL } from '../src/app/sync/supabase-project.ts';

interface Header {
  key: string;
  value: string;
}

// Run from the project folder, as npm run test:api does
const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  headers: { headers: Header[] }[];
};
const csp = config.headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value;
const directive = (name: string) =>
  csp
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find(([n]) => n === name)
    ?.slice(1) ?? [];

describe('vercel.json security headers', () => {
  it('let the app reach its Supabase project, for requests and live updates', () => {
    const host = new URL(SUPABASE_URL).host;
    assert.ok(directive('connect-src').includes(`https://${host}`));
    assert.ok(directive('connect-src').includes(`wss://${host}`));
  });

  it('allow scripts only from the site itself', () => {
    assert.deepEqual(directive('script-src'), ["'self'"]);
    assert.deepEqual(directive('object-src'), ["'none'"]);
    assert.deepEqual(directive('frame-ancestors'), ["'none'"]);
  });

  it("let the household's pictures (as blob:) and the map's load, and tell their server which site is asking", () => {
    assert.deepEqual(directive('img-src'), ["'self'", 'blob:', new URL(TILE_URL).origin]);
    const referrer = config.headers[0].headers.find((h) => h.key === 'Referrer-Policy')!.value;
    assert.equal(referrer, 'strict-origin-when-cross-origin');
  });

  it('let the app itself, and nothing in it, ask where someone is', () => {
    const policy = config.headers[0].headers.find((h) => h.key === 'Permissions-Policy')!.value;
    assert.match(policy, /geolocation=\(self\)/);
  });
});
