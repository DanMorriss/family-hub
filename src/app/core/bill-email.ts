import {
  BillEmail,
  EMAIL_ACTIONS,
  EmailAction,
  PRICE_PERIODS,
  PricePeriod,
} from './bill-email-models';
import { Bill, BillFrequency, BillQuote } from './bill-models';
import { dueDatesBetween, monthlyCost, priceOn, renewalDate } from './bill-schedule';
import { parseIsoDate, toIsoDate } from './date-utils';

/** What Claude read in an email (api/inbound-email.ts), checked. Amounts are in pence. */
export interface EmailReading {
  isBill: boolean;
  provider: string | null;
  summary: string;
  action: EmailAction;
  /** The original sender of an email someone forwarded by hand. */
  forwardedFrom: string | null;
  amount: number | null;
  dueDate: string | null;
  renewalDate: string | null;
  newPrice: { amount: number; per: PricePeriod; from: string | null } | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringOr = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const pence = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1_000_000
    ? Math.round(value * 100)
    : null;
/** A real yyyy-mm-dd day, or null. */
function day(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return toIsoDate(parseIsoDate(value)) === value ? value : null;
}

/** Claude's answer, as stored with the email, or null when there's none or it's not usable. */
export function readingFrom(raw: unknown): EmailReading | null {
  if (!isRecord(raw) || typeof raw['is_bill_email'] !== 'boolean') return null;
  const action = EMAIL_ACTIONS.find((a) => a === raw['action']) ?? 'none';
  const price = raw['new_price'];
  const per = isRecord(price) ? PRICE_PERIODS.find((p) => p === price['per']) : undefined;
  const priceAmount = isRecord(price) ? pence(price['amount']) : null;
  return {
    isBill: raw['is_bill_email'],
    provider: stringOr(raw['provider'], 80),
    summary: stringOr(raw['summary'], 500) ?? '',
    action: raw['is_bill_email'] ? action : 'none',
    forwardedFrom: stringOr(raw['forwarded_from'], 320)?.toLowerCase() ?? null,
    amount: pence(raw['amount']),
    dueDate: day(raw['due_date']),
    renewalDate: day(raw['renewal_date']),
    newPrice:
      isRecord(price) && per && priceAmount !== null
        ? { amount: priceAmount, per, from: day(price['from']) }
        : null,
  };
}

/** Domains anyone can have an address at: a sender there is the address, not the domain. */
const PUBLIC_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'live.com',
  'live.co.uk',
  'msn.com',
  'yahoo.com',
  'yahoo.co.uk',
  'icloud.com',
  'me.com',
  'aol.com',
  'btinternet.com',
  'sky.com',
  'virginmedia.com',
  'proton.me',
  'protonmail.com',
]);

/** Who an email is from, as a bill remembers it: the address's domain, or the address itself. */
export function senderKey(address: string): string {
  const email = address.trim().toLowerCase();
  const domain = email.slice(email.lastIndexOf('@') + 1);
  return !email.includes('@') || PUBLIC_DOMAINS.has(domain) ? email : domain;
}

/**
 * Which of a bill's senders an address is: the address itself (at a domain anyone can have), its
 * domain, or the closest domain it's under (aviva.co.uk for mail.aviva.co.uk). Null for none.
 */
export function matchingSender(bill: Bill, address: string): string | null {
  const key = senderKey(address);
  const senders = bill.senders ?? [];
  if (senders.includes(key)) return key;
  if (key.includes('@')) return null;
  const under = senders.filter((s) => !s.includes('@') && key.endsWith(`.${s}`));
  return under.sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * Who an email is really from: the original sender when a member of the household forwarded it
 * by hand (as Claude read it), otherwise its sender.
 */
export function senderOf(email: BillEmail, members: readonly string[]): string {
  const forwarded = readingFrom(email.reading)?.forwardedFrom;
  const byMember = members.some((m) => m.toLowerCase() === email.from);
  return byMember && forwarded ? forwarded : email.from;
}

/**
 * The bill an email is filed under, and the sender it has that matched: the closest match, as a
 * subdomain can be another bill's from its parent's (the first A to Z, if two are as close).
 */
export function filingOf(
  email: BillEmail,
  bills: readonly Bill[],
  members: readonly string[],
): { bill: Bill; sender: string } | null {
  const address = senderOf(email, members);
  let best: { bill: Bill; sender: string } | null = null;
  for (const bill of bills) {
    const sender = matchingSender(bill, address);
    if (sender && (!best || sender.length > best.sender.length)) best = { bill, sender };
  }
  return best;
}

/** The day it was sent (or else arrived), yyyy-mm-dd on this device's calendar. */
export function sentOn(email: BillEmail): string {
  const sent = Date.parse(email.sentAt);
  return toIsoDate(new Date(Number.isNaN(sent) ? email.receivedAt : sent));
}

const BLOCKS = new Set([
  'P',
  'DIV',
  'BR',
  'TR',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TABLE',
  'UL',
  'OL',
  'HR',
  'BLOCKQUOTE',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
]);

/** HTML as plain text, a line for each block, with a link's address after its words. */
export function htmlToText(html: string): string {
  // Parsed, not shown: DOMParser runs no scripts and loads nothing
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push((node.textContent ?? '').replace(/\s+/g, ' '));
      return;
    }
    if (!(node instanceof Element) || ['SCRIPT', 'STYLE', 'HEAD'].includes(node.tagName)) return;
    const block = BLOCKS.has(node.tagName);
    if (block) out.push('\n');
    node.childNodes.forEach(walk);
    const href = node.tagName === 'A' ? node.getAttribute('href') : null;
    if (href && /^https?:\/\//i.test(href) && !node.textContent?.includes(href)) {
      out.push(` (${href})`);
    }
    if (block) out.push('\n');
    else if (node.tagName === 'TD' || node.tagName === 'TH') out.push(' ');
  };
  walk(doc.body);
  return out
    .join('')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** What an email says, as text. */
export const emailText = (email: BillEmail): string =>
  email.text || (email.html ? htmlToText(email.html) : '');

/** Text in pieces, with each web address as a link. */
export function linkParts(text: string): { text: string; href: string | null }[] {
  const parts: { text: string; href: string | null }[] = [];
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/gi)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), href: null });
    parts.push({ text: match[0], href: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), href: null });
  return parts;
}

/** How often a bill is paid, for a price paid this often. */
export const PERIOD_FREQUENCY: Record<PricePeriod, BillFrequency> = {
  week: 'weekly',
  month: 'monthly',
  quarter: 'quarterly',
  year: 'yearly',
};

/** A price paid this often, as paid as often as the bill is. */
export function priceFor(bill: Bill, amount: number, per: PricePeriod): number {
  const frequency = PERIOD_FREQUENCY[per];
  if (frequency === bill.frequency && monthlyCost(1, bill) === monthlyCost(1, { frequency })) {
    return amount;
  }
  const monthly = monthlyCost(amount, { frequency });
  return Math.round(monthly / monthlyCost(1, bill));
}

/** A change an email suggests making to its bill, for someone to make or not. */
export type Suggestion =
  | { kind: 'quote'; quote: BillQuote }
  | { kind: 'price'; amount: number; from: string }
  | { kind: 'payment'; due: string; amount: number }
  | { kind: 'contract-end'; date: string };

/**
 * What an email suggests changing on its bill, leaving out what the bill already says. `paid` is
 * what a payment due that day comes to now.
 */
export function suggestionsFor(
  bill: Bill,
  reading: EmailReading,
  today: string,
  paid: (due: string) => number,
): Suggestion[] {
  const suggestions: Suggestion[] = [];
  const price = reading.newPrice && {
    amount: priceFor(bill, reading.newPrice.amount, reading.newPrice.per),
    from: reading.newPrice.from,
  };
  if (reading.action === 'renewal-quote' && price) {
    const renewsOn = price.from ?? reading.renewalDate ?? renewalDate(bill, today);
    const quote = renewsOn ? { amount: price.amount, renewsOn } : null;
    const same = bill.quote?.amount === quote?.amount && bill.quote?.renewsOn === renewsOn;
    if (quote && !same) suggestions.push({ kind: 'quote', quote });
  }
  if (reading.action === 'price-change' && price?.from) {
    if (priceOn(bill, price.from) !== price.amount) {
      suggestions.push({ kind: 'price', amount: price.amount, from: price.from });
    }
  }
  const { dueDate, amount } = reading;
  if (bill.varies && dueDate && amount !== null && dueDatesBetween(bill, dueDate, dueDate).length) {
    if (paid(dueDate) !== amount) suggestions.push({ kind: 'payment', due: dueDate, amount });
  }
  const ends = reading.action === 'renewal-quote' || reading.action === 'contract-ending';
  if (ends && reading.renewalDate && renewalDate(bill, today) !== reading.renewalDate) {
    suggestions.push({ kind: 'contract-end', date: reading.renewalDate });
  }
  return suggestions;
}
