/**
 * POST /api/inbound-email: Postmark's inbound webhook. Each email sent to a household's address
 * (api/email-address.ts) arrives here as Postmark's JSON. The function stores it for the
 * household whose token follows the + in the address, then asks Claude what it says (amounts,
 * dates, what needs doing). The app reads that answer with core/bill-email.ts.
 *
 * Postmark signs in with the password in the webhook's address
 * (https://postmark:<INBOUND_EMAIL_SECRET>@…/api/inbound-email). Stores it with the Supabase
 * project's secret key (SUPABASE_SECRET_KEY), calling only receive_bill_email() and
 * add_bill_email_reading(): the key can do anything, so it lives only in Vercel's environment.
 * Postmark tries again later when the answer isn't 2xx, so only a failure to store gives one.
 *
 * Runs as a Vercel Function. Kept to syntax Node can run directly, so its tests need no build.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import {
  type BillEmail,
  EMAIL_ACTIONS,
  MAX_EMAIL_HTML_BYTES,
  MAX_EMAIL_TEXT_BYTES,
  PRICE_PERIODS,
} from '../src/app/core/bill-email-models.ts';
import { MODEL, claudeFromEnv } from './_lib/claude.ts';
import { json, rpc } from './_lib/server.ts';

export const maxDuration = 60;

/** More in a day than this, and the rest are stored without asking Claude. */
export const READ_PER_DAY = 30;

export interface InboundDeps {
  fetch: typeof fetch;
  claude: () => Pick<Anthropic, 'beta'> | null;
  /** The password Postmark signs in with; undefined when it isn't set up. */
  secret: string | undefined;
  /** Supabase's secret key, to store emails; undefined when it isn't set up. */
  supabaseKey: string | undefined;
}

const defaultDeps: InboundDeps = {
  fetch: (input, init) => fetch(input, init),
  claude: claudeFromEnv,
  secret: process.env['INBOUND_EMAIL_SECRET'],
  supabaseKey: process.env['SUPABASE_SECRET_KEY'],
};

const SYSTEM = `You read emails sent to a UK household's bills tracker. Most are from the household's providers (energy, water, council tax, broadband, phones, insurance, subscriptions and the like), forwarded automatically. Read what the email says, and nothing more.

- is_bill_email: false for anything not about a bill, a payment, a price or a contract: newsletters, offers, sign-in codes, mail-forwarding confirmations.
- provider: the company it's from, as people call it ("Octopus Energy", "Thames Water"), or null.
- summary: one short plain sentence on what it says, such as "Your car insurance renews on 20 December for £652.00 a year." Keep account numbers and personal details out.
- action: what it asks of the household. renewal-quote: a renewal price or quote. price-change: a price going up or down. payment-due: a bill to pay, or a payment about to be taken. payment-problem: a payment that failed or is overdue. contract-ending: a contract or fixed deal ending. other-action: anything else they must do. none: nothing to do (a receipt, a statement, a payment taken as expected).
- forwarded_from: if someone forwarded the email by hand, the original sender's email address; otherwise null.
- amount: the amount due or paid this time, in pounds, or null.
- due_date: the day it's due or will be taken, or null.
- renewal_date: the day a contract, policy or subscription renews or ends, or null.
- new_price: a renewal price, or a price after a change: its amount in pounds, how often it's paid (per), and the day it starts (from, or null). Null if there's none. For a price given both monthly and yearly, give the one the household would pay by default as described.

Dates are yyyy-mm-dd. A date without a year is the next one after the email was sent. Copy amounts as the email gives them; don't work any out.`;

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });
const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'is_bill_email',
    'provider',
    'summary',
    'action',
    'forwarded_from',
    'amount',
    'due_date',
    'renewal_date',
    'new_price',
  ],
  properties: {
    is_bill_email: { type: 'boolean' },
    provider: nullable({ type: 'string' }),
    summary: { type: 'string' },
    action: { type: 'string', enum: [...EMAIL_ACTIONS] },
    forwarded_from: nullable({ type: 'string' }),
    amount: nullable({ type: 'number' }),
    due_date: nullable(DATE),
    renewal_date: nullable(DATE),
    new_price: nullable({
      type: 'object',
      additionalProperties: false,
      required: ['amount', 'per', 'from'],
      properties: {
        amount: { type: 'number' },
        per: { type: 'string', enum: [...PRICE_PERIODS] },
        from: nullable(DATE),
      },
    }),
  },
};

/** Whether the request signs in with the secret, as Basic auth with any user name. */
export function signedIn(request: Request, secret: string): boolean {
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Basic ')) return false;
  const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
  const password = decoded.slice(decoded.indexOf(':') + 1);
  // Hashed first, so the comparison takes as long whatever the length
  const hash = (text: string) => createHash('sha256').update(text).digest();
  return decoded.includes(':') && timingSafeEqual(hash(password), hash(secret));
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : '';

/** HTML read at most, before slimming: enough for any bill, and quick to go through. */
const MAX_HTML_IN = 300_000;

/** At most this many bytes of UTF-8, cut between characters; with whether it was cut. */
export function cutToBytes(value: string, max: number): { text: string; cut: boolean } {
  const bytes = Buffer.from(value);
  if (bytes.length <= max) return { text: value, cut: false };
  return {
    text: bytes
      .subarray(0, max)
      .toString('utf8')
      .replace(/\uFFFD+$/, ''),
    cut: true,
  };
}

/**
 * Without comments, and head, style and script elements. Found by searching on from each,
 * rather than by one pattern, so the time it takes grows only with the length.
 */
function withoutHidden(html: string): string {
  // ASCII letters only, so every index matches the HTML's
  const lower = html.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  const opening = /<!--|<(head|style|script)\b/g;
  let out = '';
  let from = 0;
  for (let match = opening.exec(lower); match; match = opening.exec(lower)) {
    out += html.slice(from, match.index);
    const tag = match[1];
    const closing = lower.indexOf(tag ? `</${tag}` : '-->', match.index);
    // Never closed: the rest goes
    if (closing < 0) return out;
    const end = tag ? lower.indexOf('>', closing) + 1 : closing + 3;
    if (end <= 0) return out;
    from = opening.lastIndex = end;
  }
  return out + html.slice(from);
}

/** HTML without what isn't shown: head, styles, scripts, comments and attributes, except links. */
export function slimHtml(html: string): string {
  return withoutHidden(html.slice(0, MAX_HTML_IN))
    .replace(
      /<(\/?)([a-z][a-z0-9]*)([^<>]*)>/gi,
      (_, end: string, tag: string, attributes: string) => {
        const href =
          !end && tag.toLowerCase() === 'a' && attributes.match(/\bhref\s*=\s*("[^"]*"|'[^']*')/i);
        return href ? `<a href=${href[1]}>` : `<${end}${tag}>`;
      },
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/** The household's token: what follows the + in the address it was sent to. */
export function tokenOf(body: Record<string, unknown>): string | null {
  const to = Array.isArray(body['ToFull']) ? (body['ToFull'] as Record<string, unknown>[]) : [];
  const hashes = [body['MailboxHash'], ...to.map((t) => t?.['MailboxHash'])];
  const token = hashes.find((h) => typeof h === 'string' && h !== '');
  return typeof token === 'string' && /^[a-f0-9]{20,64}$/.test(token) ? token : null;
}

/** Postmark's JSON as the app's record, cut to size. */
export function emailFrom(body: Record<string, unknown>): Omit<BillEmail, 'id' | 'receivedAt'> {
  const from = (body['FromFull'] ?? {}) as Record<string, unknown>;
  const plain = cutToBytes(
    text(body['TextBody'], MAX_EMAIL_TEXT_BYTES + 1).trim(),
    MAX_EMAIL_TEXT_BYTES,
  );
  const html = plain.text
    ? null
    : cutToBytes(slimHtml(text(body['HtmlBody'], MAX_HTML_IN)), MAX_EMAIL_HTML_BYTES);
  return {
    from: text(from['Email'] ?? body['From'], 320).toLowerCase(),
    fromName: text(from['Name'], 200),
    subject: text(body['Subject'], 300),
    sentAt: text(body['Date'], 100),
    text: plain.text,
    ...(html?.text ? { html: html.text } : {}),
    ...(plain.cut || html?.cut ? { truncated: true } : {}),
  };
}

async function read(
  client: Pick<Anthropic, 'beta'>,
  email: Omit<BillEmail, 'id' | 'receivedAt'>,
): Promise<unknown> {
  const message = await client.beta.messages.create(
    {
      model: MODEL,
      max_tokens: 4000,
      // If a safety check declines, Anthropic runs it on its recommended fallback model
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                `From: ${email.fromName} <${email.from}>\nSent: ${email.sentAt}\n` +
                `Subject: ${email.subject}\n\n<email>\n${email.text || email.html}\n</email>`,
            },
          ],
        },
      ],
    },
    // Well within the function's 60 seconds, so the email it's stored is read or left unread
    { timeout: 40_000 },
  );
  if (message.stop_reason !== 'end_turn') return null;
  const answer = message.content.find((b) => b.type === 'text');
  return answer?.type === 'text' ? JSON.parse(answer.text) : null;
}

export async function handleInbound(request: Request, deps: InboundDeps): Promise<Response> {
  if (!deps.secret || deps.secret.length < 16 || !deps.supabaseKey) {
    return json(503, { error: 'not-set-up' });
  }
  if (!signedIn(request, deps.secret)) return json(401, { error: 'sign-in' });
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return json(400, { error: 'empty' });
  const postmark = body as Record<string, unknown>;
  const token = tokenOf(postmark);
  const id = text(postmark['MessageID'], 200);
  // Nothing to try again: an address no household has, or nothing to store
  if (!token || !id) return json(200, { stored: false });

  const email = emailFrom(postmark);
  // A legacy service_role key is a JWT that goes in both headers; a new secret key in apikey only
  const key = deps.supabaseKey;
  const asServer = key.startsWith('sb_secret_')
    ? { apikey: key }
    : { apikey: key, authorization: `Bearer ${key}` };
  let stored: { household?: boolean; stored?: boolean; recent?: number };
  try {
    const response = await rpc(
      deps.fetch,
      'receive_bill_email',
      { token, email_id: id, email },
      asServer,
    );
    if (!response.ok) return json(502, { error: 'busy' });
    stored = (await response.json()) as typeof stored;
  } catch {
    return json(502, { error: 'busy' });
  }
  if (!stored.stored) return json(200, { stored: false });

  const client = deps.claude();
  if (!client || (stored.recent ?? 0) >= READ_PER_DAY) return json(200, { stored: true });
  try {
    const reading = await read(client, email);
    if (reading) {
      await rpc(deps.fetch, 'add_bill_email_reading', { token, email_id: id, reading }, asServer);
    }
  } catch {
    // Kept without a reading: the app shows the email as it is
  }
  return json(200, { stored: true });
}

export function POST(request: Request): Promise<Response> {
  return handleInbound(request, defaultDeps);
}
