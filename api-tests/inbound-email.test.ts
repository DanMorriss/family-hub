import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import {
  type InboundDeps,
  READ_PER_DAY,
  emailFrom,
  handleInbound,
  slimHtml,
  tokenOf,
} from '../api/inbound-email.ts';

const SECRET = 'a-long-enough-secret';
const TOKEN = '2c8cac5826a77b163b0abd71';

const POSTMARK = {
  MessageID: 'msg-1',
  FromFull: { Email: 'Renewals@Aviva.co.uk', Name: 'Aviva' },
  Subject: 'Your renewal',
  Date: 'Tue, 8 Dec 2026 09:12:00 +0000',
  TextBody: 'Your car insurance renews on 20 December for £652.00.',
  HtmlBody: '<p>Your car insurance…</p>',
  MailboxHash: TOKEN,
};

const READING = {
  is_bill_email: true,
  provider: 'Aviva',
  summary: 'Your car insurance renews on 20 December for £652.00 a year.',
  action: 'renewal-quote',
  forwarded_from: null,
  amount: null,
  due_date: null,
  renewal_date: '2026-12-20',
  new_price: { amount: 652, per: 'year', from: '2026-12-20' },
};

type Call = { name: string; body: Record<string, unknown>; headers: Headers };

/** Supabase stores the email (as `stored` says) and records each call; Claude answers READING. */
function fakeDeps(
  stored: Record<string, unknown> = { household: true, stored: true, recent: 0 },
  changes: Partial<InboundDeps> = {},
) {
  const calls: Call[] = [];
  const sent: Record<string, unknown>[] = [];
  const claude = {
    beta: {
      messages: {
        create: async (params: Record<string, unknown>) => {
          sent.push(params);
          return {
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: JSON.stringify(READING) }],
          };
        },
      },
    },
  } as unknown as Pick<Anthropic, 'beta'>;
  const deps: InboundDeps = {
    fetch: async (input, init) => {
      const name = String(input).split('/rpc/')[1];
      calls.push({
        name,
        body: JSON.parse(String(init?.body)),
        headers: new Headers(init?.headers),
      });
      return Response.json(name === 'receive_bill_email' ? stored : null);
    },
    claude: () => claude,
    secret: SECRET,
    supabaseKey: 'sb_secret_test',
    ...changes,
  };
  return { deps, calls, sent };
}

function request(body: unknown, password = SECRET) {
  return new Request('https://app.example/api/inbound-email', {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`postmark:${password}`).toString('base64')}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('handleInbound', () => {
  it('stores an email for the household in its address, then what Claude read in it', async () => {
    const { deps, calls, sent } = fakeDeps();
    const response = await handleInbound(request(POSTMARK), deps);
    assert.equal(response.status, 200);
    assert.deepEqual(
      calls.map((c) => c.name),
      ['receive_bill_email', 'add_bill_email_reading'],
    );
    assert.deepEqual(calls[0].body, {
      token: TOKEN,
      email_id: 'msg-1',
      email: {
        from: 'renewals@aviva.co.uk',
        fromName: 'Aviva',
        subject: 'Your renewal',
        sentAt: 'Tue, 8 Dec 2026 09:12:00 +0000',
        text: 'Your car insurance renews on 20 December for £652.00.',
      },
    });
    assert.deepEqual(calls[1].body, { token: TOKEN, email_id: 'msg-1', reading: READING });
    // A new secret key goes in apikey only
    assert.equal(calls[0].headers.get('apikey'), 'sb_secret_test');
    assert.equal(calls[0].headers.get('authorization'), null);
    assert.match(JSON.stringify(sent[0]['messages']), /Subject: Your renewal/);
  });

  it('sends a legacy service_role key as a bearer token too', async () => {
    const { deps, calls } = fakeDeps(undefined, { supabaseKey: 'eyJhbGciOi.legacy' });
    await handleInbound(request(POSTMARK), deps);
    assert.equal(calls[0].headers.get('authorization'), 'Bearer eyJhbGciOi.legacy');
  });

  it('refuses anyone without the secret, and works only once it is set up', async () => {
    const { deps, calls } = fakeDeps();
    assert.equal((await handleInbound(request(POSTMARK, 'guess'), deps)).status, 401);
    const noAuth = new Request('https://app.example/api/inbound-email', { method: 'POST' });
    assert.equal((await handleInbound(noAuth, deps)).status, 401);
    const short = fakeDeps(undefined, { secret: 'short' });
    assert.equal((await handleInbound(request(POSTMARK, 'short'), short.deps)).status, 503);
    const noKey = fakeDeps(undefined, { supabaseKey: undefined });
    assert.equal((await handleInbound(request(POSTMARK), noKey.deps)).status, 503);
    assert.equal(calls.length, 0);
  });

  it('drops an email to an address without a token, without asking Claude', async () => {
    const { deps, calls } = fakeDeps();
    const response = await handleInbound(request({ ...POSTMARK, MailboxHash: '' }), deps);
    assert.equal(response.status, 200);
    assert.equal(calls.length, 0);
  });

  it("doesn't ask Claude about an email it didn't store, or past the day's limit", async () => {
    for (const stored of [
      { household: false },
      { household: true, stored: false, recent: 0 },
      { household: true, stored: true, recent: READ_PER_DAY },
    ]) {
      const { deps, sent } = fakeDeps(stored);
      assert.equal((await handleInbound(request(POSTMARK), deps)).status, 200);
      assert.equal(sent.length, 0);
    }
  });

  it('asks Postmark to try again when the email could not be stored', async () => {
    const { deps } = fakeDeps(undefined, {
      fetch: async () => Response.json({ message: 'down' }, { status: 500 }),
    });
    assert.equal((await handleInbound(request(POSTMARK), deps)).status, 502);
    const offline = fakeDeps(undefined, {
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    assert.equal((await handleInbound(request(POSTMARK), offline.deps)).status, 502);
  });

  it('keeps the email when Claude fails', async () => {
    const { deps, calls } = fakeDeps(undefined, {
      claude: () =>
        ({
          beta: { messages: { create: async () => Promise.reject(new Error('overloaded')) } },
        }) as unknown as Pick<Anthropic, 'beta'>,
    });
    assert.equal((await handleInbound(request(POSTMARK), deps)).status, 200);
    assert.deepEqual(
      calls.map((c) => c.name),
      ['receive_bill_email'],
    );
  });
});

describe('the email as stored', () => {
  it('finds the token in the address it was sent to', () => {
    assert.equal(tokenOf({ MailboxHash: TOKEN }), TOKEN);
    assert.equal(tokenOf({ MailboxHash: '', ToFull: [{ MailboxHash: TOKEN }] }), TOKEN);
    assert.equal(tokenOf({ MailboxHash: 'not a token' }), null);
    assert.equal(tokenOf({}), null);
  });

  it('keeps the HTML, slimmed, only when there is no text, and cuts either to size', () => {
    const html = emailFrom({ ...POSTMARK, TextBody: '  ' });
    assert.equal(html.text, '');
    assert.equal(html.html, '<p>Your car insurance…</p>');
    const long = emailFrom({ ...POSTMARK, TextBody: 'x'.repeat(30_000) });
    assert.equal(long.text.length, 24_000);
    assert.equal(long.truncated, true);
    // Cut by bytes, between characters: £ is two
    const pounds = emailFrom({ ...POSTMARK, TextBody: `x${'£'.repeat(20_000)}` });
    assert.equal(Buffer.byteLength(pounds.text), 23_999);
    assert.equal(pounds.truncated, true);
    assert.equal(emailFrom(POSTMARK).truncated, undefined);
    assert.equal(emailFrom({}).from, '');
  });

  it('slims HTML to what is shown, keeping links', () => {
    assert.equal(
      slimHtml(
        '<html><head><title>x</title></head><style>p{}</style><!-- hi --><script>bad()</script>' +
          '<p class="big" style="color:red">Pay <a class="b" href="https://aviva.co.uk/pay" target="_blank">here</a></p>',
      ),
      '<html><p>Pay <a href="https://aviva.co.uk/pay">here</a></p>',
    );
    assert.equal(slimHtml('<p>Hi</p><style>never closed'), '<p>Hi</p>');
    assert.equal(slimHtml('<p>Hi</p><!-- never closed <p>x</p>'), '<p>Hi</p>');
  });

  it('slims HTML made to be slow in a moment', () => {
    const started = performance.now();
    slimHtml('<style'.repeat(50_000) + '<!--'.repeat(50_000) + '<a'.repeat(50_000));
    assert.ok(performance.now() - started < 1000);
  });
});
