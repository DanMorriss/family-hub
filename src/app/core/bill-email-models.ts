/**
 * An email from a provider, as api/inbound-email.ts stores it (with receive_bill_email() in
 * supabase/schema.sql). Plain values only, with no imports, so the server functions can use this
 * file directly.
 */
export interface BillEmail {
  id: string;
  /** The sender's address, in lower case. */
  from: string;
  fromName: string;
  subject: string;
  /** Its Date header, as sent: "Tue, 8 Dec 2026 09:12:00 +0000". */
  sentAt: string;
  /** When it arrived, in ms since the epoch, by the server's clock: a year on, it's deleted. */
  receivedAt: number;
  text: string;
  /** Only when it has no plain text: its HTML, without styles, scripts or attributes. */
  html?: string;
  /** Cut short to fit. */
  truncated?: boolean;
  /** What Claude read in it, as it answered: core/bill-email.ts readingFrom() checks it. */
  reading?: unknown;
  /** Someone has dealt with it, so it no longer waits on the bills page. */
  handled?: boolean;
}

/** What an email asks of the household, as Claude reads it. */
export const EMAIL_ACTIONS = [
  'renewal-quote',
  'price-change',
  'payment-due',
  'payment-problem',
  'contract-ending',
  'other-action',
  'none',
] as const;
export type EmailAction = (typeof EMAIL_ACTIONS)[number];

/** How often a price an email gives is paid. */
export const PRICE_PERIODS = ['week', 'month', 'quarter', 'year'] as const;
export type PricePeriod = (typeof PRICE_PERIODS)[number];

/**
 * Bytes kept of an email's text, or of its HTML when it has no text: with the rest of the email
 * and what Claude read in it, well within what a record can hold (64 kB, supabase/schema.sql).
 */
export const MAX_EMAIL_TEXT_BYTES = 24_000;
export const MAX_EMAIL_HTML_BYTES = 32_000;
