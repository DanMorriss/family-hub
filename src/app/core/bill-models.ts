/** How often a bill is paid. */
export const BILL_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type BillFrequency = (typeof BILL_FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<BillFrequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  yearly: 'Yearly',
};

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

/** Something the household pays again and again: a bill, a subscription or a renewal. */
export interface Bill {
  id: string;
  /** What it's for, e.g. Car insurance. */
  name: string;
  /** Who it's paid to, e.g. Aviva. */
  provider: string;
  /** Free text: one of SUGGESTED_BILL_CATEGORIES or the household's own. */
  category: string;
  frequency: BillFrequency;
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
