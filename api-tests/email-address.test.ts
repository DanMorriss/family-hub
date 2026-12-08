import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type AddressDeps, addressWith, handleAddress } from '../api/email-address.ts';

const TOKEN = '2c8cac5826a77b163b0abd71';
const INBOUND = 'abc123@inbound.postmarkapp.com';

const RENEWED = 'ffffffffffffffffffffffff';

/** Supabase gives "Bearer adult" the token, and refuses "Bearer child" as the schema does. */
const deps = (inbound: string | undefined = INBOUND): AddressDeps => ({
  inbound,
  fetch: async (_input, init) => {
    const auth = new Headers(init?.headers).get('authorization');
    const { renew } = JSON.parse(String(init?.body)) as { renew: boolean };
    if (auth === 'Bearer adult') return Response.json(renew ? RENEWED : TOKEN);
    if (auth === 'Bearer child') {
      return Response.json({ message: 'Only adults can see this' }, { status: 400 });
    }
    return Response.json({ message: 'JWT expired' }, { status: 401 });
  },
});

const request = (token?: string, body: unknown = {}) =>
  new Request('https://app.example/api/email-address', {
    method: 'POST',
    headers: token ? { authorization: token } : {},
    body: JSON.stringify(body),
  });

describe('handleAddress', () => {
  it("gives an adult the household's address", async () => {
    const response = await handleAddress(request('Bearer adult'), deps());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      address: `abc123+${TOKEN}@inbound.postmarkapp.com`,
    });
  });

  it('gives a new address when asked', async () => {
    const response = await handleAddress(request('Bearer adult', { renew: true }), deps());
    assert.deepEqual(await response.json(), {
      address: `abc123+${RENEWED}@inbound.postmarkapp.com`,
    });
  });

  it('refuses a child, someone signed out, and works only once set up', async () => {
    assert.equal((await handleAddress(request('Bearer child'), deps())).status, 403);
    assert.equal((await handleAddress(request('Bearer expired'), deps())).status, 401);
    assert.equal((await handleAddress(request(), deps())).status, 401);
    assert.equal((await handleAddress(request('Bearer adult'), deps(''))).status, 503);
  });

  it('puts the token after a + in the address', () => {
    assert.equal(addressWith(` ${INBOUND} `, 'tok'), 'abc123+tok@inbound.postmarkapp.com');
    assert.equal(addressWith('abc+old@inbound.postmarkapp.com', 'tok'), null);
    assert.equal(addressWith('not an address', 'tok'), null);
  });
});
