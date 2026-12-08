/** How often a bill is paid. */
export type BillFrequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

/** How a bill is paid. All but `manual` are taken without anyone doing anything. */
export const PAYMENT_METHODS = ['direct-debit', 'standing-order', 'card', 'manual'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  'direct-debit': 'Direct debit',
  'standing-order': 'Standing order',
  card: 'Card, taken automatically',
  manual: 'Paid by hand',
};

/** Offered when choosing a category; the household can type its own. */
export const SUGGESTED_BILL_CATEGORIES = [
  'Home',
  'Utilities',
  'Insurance',
  'Subscriptions',
  'Car',
] as const;

export const BILL_NAME_MAX = 80;
export const BILL_TEXT_MAX = 4000;

/** A bill's price from a date on. Amounts are in pence, so sums are exact. */
export interface BillPrice {
  /** yyyy-mm-dd, or null for the first price: since before the bill was added. */
  from: string | null;
  amount: number;
}

/** The price offered for the bill's next term, to compare before it renews. */
export interface BillQuote {
  /** In pence, each time it's paid (as the bill's price). */
  amount: number;
  /** The day the new price would start: the renewal. */
  renewsOn: string;
}

/** A provider the bill was with before switching, and when. */
export interface PastProvider {
  name: string;
  /** yyyy-mm-dd, or null for since before the bill was added. */
  from: string | null;
  /** The day it switched away. */
  to: string;
}

/** Something the household pays again and again: a bill, a subscription or a renewal. */
export interface Bill {
  id: string;
  /** What it's for, e.g. Car insurance. */
  name: string;
  /** Who it's paid to, e.g. Aviva. */
  provider: string;
  /** When it switched to this provider; missing or null for since it was added. */
  providerSince?: string | null;
  /** Providers it was with before, oldest first. Missing on a bill that never switched. */
  pastProviders?: PastProvider[];
  /** The quote for its next term, until it's accepted or dropped. */
  quote?: BillQuote | null;
  /**
   * Who its emails come from (core/bill-email.ts senderKey): a domain such as aviva.co.uk, or a
   * whole address at a domain anyone can have, such as gmail.com. Missing on a bill with none.
   */
  senders?: string[];
  /** Free text: one of SUGGESTED_BILL_CATEGORIES or the household's own. */
  category: string;
  frequency: BillFrequency;
  /**
   * For a weekly bill paid every 2 or more weeks, how many; and for a monthly bill, months.
   * Missing when it's every one. Each is read only with its own frequency, so one an older
   * version of the app leaves behind, changing the frequency, doesn't count for the other.
   * (An older version reads them as every one.)
   */
  everyWeeks?: number;
  everyMonths?: number;
  /** A day it's due (yyyy-mm-dd); the others follow from it, before and after. */
  due: string;
  /**
   * When its due day or frequency last changed: earlier times it was due, worked out on the new
   * schedule, aren't asked about, as they never were due. Missing on a bill never changed.
   */
  scheduleFrom?: string | null;
  method: PaymentMethod;
  /** Oldest first, never empty. The last one in effect is the price. */
  prices: BillPrice[];
  /** The amount changes each time (e.g. energy), so the price is a guide. */
  varies: boolean;
  accountUrl: string;
  phone: string;
  /** The account or customer number. */
  reference: string;
  notes: string;
  contractStart: string | null;
  /** When the contract ends or the bill renews. */
  contractEnd: string | null;
  minimumTermMonths: number | null;
  /** How many days' notice it needs to leave. */
  noticeDays: number | null;
  /** In pence. */
  exitFee: number | null;
  /** The family member (`Person`) it's for, or null for the household. */
  personId: string | null;
  /** The bank account or card it's paid from, as the household names it. */
  paidFrom: string;
  /** ms since the epoch. */
  createdAt: number;
  updatedAt: number;
}

/** One payment of a bill: what was paid, when, and its todo. Id `${billId}|${due}`. */
export interface BillPayment {
  billId: string;
  /** The day it was due. */
  due: string;
  /** In pence, when it differs from the bill's price (a bill that varies), else null. */
  amount: number | null;
  /** The day it was paid, or null. */
  paidOn: string | null;
  /** The todo made for paying it, if any. */
  todoId: string | null;
}

/** When the household is paid: a day of the month, or the last working day. */
export type Payday = { kind: 'day'; day: number } | { kind: 'last-working-day' };

export const DEFAULT_PAYDAY: Payday = { kind: 'last-working-day' };

export const paymentId = (billId: string, due: string) => `${billId}|${due}`;
