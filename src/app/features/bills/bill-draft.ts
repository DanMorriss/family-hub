import { maxLength, pattern, required, schema, validate } from '@angular/forms/signals';
import {
  BILL_NAME_MAX,
  BILL_TEXT_MAX,
  Bill,
  BillPrice,
  PaymentMethod,
} from '../../core/bill-models';
import { BillEmail } from '../../core/bill-email-models';
import { EmailReading, PERIOD_FREQUENCY } from '../../core/bill-email';
import {
  Schedule,
  dueDatesBetween,
  monthlyCost,
  nextDue,
  priceOn,
  withPrice,
} from '../../core/bill-schedule';
import { BillDraft } from '../../core/bill-store';
import { POUNDS_PATTERN, parsePounds, poundsForInput } from '../../core/money';

/** The How often choices: a bill's frequencies, and every few weeks or months. */
export const HOW_OFTEN = ['weekly', 'weeks', 'monthly', 'months', 'quarterly', 'yearly'] as const;
export type HowOften = (typeof HOW_OFTEN)[number];

export const HOW_OFTEN_LABELS: Record<HowOften, string> = {
  weekly: 'Weekly',
  weeks: 'Every few weeks',
  monthly: 'Monthly',
  months: 'Every few months',
  quarterly: 'Every 3 months',
  yearly: 'Yearly',
};

/** The most weeks or months apart. */
export const MOST_APART: Record<'weeks' | 'months', number> = { weeks: 52, months: 24 };

/** The bill form, as typed: numbers and amounts as text, '' for none. */
export interface Draft {
  name: string;
  provider: string;
  category: string;
  amount: string;
  /** When a changed amount starts. */
  priceFrom: string;
  /** When it moved to a new provider. */
  switchedOn: string;
  varies: boolean;
  frequency: HowOften;
  /** How many weeks or months apart, for every few. */
  every: string;
  due: string;
  method: PaymentMethod;
  accountUrl: string;
  phone: string;
  reference: string;
  notes: string;
  contractStart: string;
  contractEnd: string;
  minimumTermMonths: string;
  noticeDays: string;
  exitFee: string;
  personId: string;
  paidFrom: string;
}

const WHOLE_NUMBER = /^\s*\d{1,4}\s*$/;
/** A web address, with or without https:// (added on saving). */
const WEB_ADDRESS = /^(https?:\/\/)?[^\s/.]+\.[^\s]+$/i;
const AMOUNT_MESSAGE = 'Enter an amount in pounds, like 84.50.';

export const billSchema = schema<Draft>((p) => {
  required(p.name, { message: 'Say what the bill is for.' });
  maxLength(p.name, BILL_NAME_MAX);
  maxLength(p.provider, BILL_NAME_MAX);
  maxLength(p.category, BILL_NAME_MAX);
  required(p.amount, { message: 'Enter how much it is.' });
  pattern(p.amount, POUNDS_PATTERN, { message: AMOUNT_MESSAGE });
  validate(p.every, ({ value, valueOf }) => {
    const often = valueOf(p.frequency);
    if (often !== 'weeks' && often !== 'months') return undefined;
    const n = Number(value());
    if (/^\s*\d+\s*$/.test(value()) && n >= 2 && n <= MOST_APART[often]) return undefined;
    return { kind: 'every', message: `Enter a number of ${often} from 2 to ${MOST_APART[often]}.` };
  });
  required(p.due, { message: 'Choose when it’s next due.' });
  pattern(p.accountUrl, WEB_ADDRESS, { message: 'Enter a web address, like example.com/account.' });
  maxLength(p.accountUrl, 2000);
  maxLength(p.phone, 40);
  maxLength(p.reference, 100);
  maxLength(p.notes, BILL_TEXT_MAX);
  pattern(p.minimumTermMonths, WHOLE_NUMBER, { message: 'Enter a number of months.' });
  pattern(p.noticeDays, WHOLE_NUMBER, { message: 'Enter a number of days.' });
  pattern(p.exitFee, POUNDS_PATTERN, { message: AMOUNT_MESSAGE });
  maxLength(p.paidFrom, BILL_NAME_MAX);
});

const wholeOrNull = (text: string) => (text.trim() ? Number(text) : null);
const poundsOrNull = (text: string) => (text.trim() ? parsePounds(text) : null);
const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** A new bill, or one as it is, to change. */
export function toDraft(bill: Bill | null, today: string): Draft {
  if (!bill) {
    return {
      name: '',
      provider: '',
      category: '',
      amount: '',
      priceFrom: today,
      switchedOn: today,
      varies: false,
      frequency: 'monthly',
      every: '2',
      due: today,
      method: 'direct-debit',
      accountUrl: '',
      phone: '',
      reference: '',
      notes: '',
      contractStart: '',
      contractEnd: '',
      minimumTermMonths: '',
      noticeDays: '',
      exitFee: '',
      personId: '',
      paidFrom: '',
    };
  }
  return {
    name: bill.name,
    provider: bill.provider,
    category: bill.category,
    amount: poundsForInput(priceOn(bill, today)),
    priceFrom: today,
    switchedOn: today,
    varies: bill.varies,
    ...howOftenOf(bill),
    due: nextDue(bill, today) ?? bill.due,
    method: bill.method,
    accountUrl: bill.accountUrl,
    phone: bill.phone,
    reference: bill.reference,
    notes: bill.notes,
    contractStart: bill.contractStart ?? '',
    contractEnd: bill.contractEnd ?? '',
    minimumTermMonths: bill.minimumTermMonths?.toString() ?? '',
    noticeDays: bill.noticeDays?.toString() ?? '',
    exitFee: bill.exitFee === null ? '' : poundsForInput(bill.exitFee),
    personId: bill.personId ?? '',
    paidFrom: bill.paidFrom,
  };
}

/**
 * The prices once saved: a new bill's from the start; a changed amount from the day given,
 * replacing any price set to start on or after it.
 */
export function pricesAfter(
  bill: Bill | null,
  amount: number,
  from: string,
  today: string,
): BillPrice[] {
  return bill ? withPrice(bill, amount, from || today) : [{ from: null, amount }];
}

/** How often a bill is paid, as the form shows it. */
function howOftenOf(bill: Bill): { frequency: HowOften; every: string } {
  const { frequency, everyWeeks = 1, everyMonths = 1 } = bill;
  if (frequency === 'weekly' && everyWeeks > 1)
    return { frequency: 'weeks', every: `${everyWeeks}` };
  if (frequency === 'monthly' && everyMonths > 1)
    return { frequency: 'months', every: `${everyMonths}` };
  return { frequency, every: '2' };
}

/**
 * How often, as the form says, as a bill keeps it: every 3 or 12 months is saved as quarterly
 * or yearly, which older versions of the app understand. Every one has neither count, replacing
 * any the bill had.
 */
export function scheduleOf(draft: Pick<Draft, 'frequency' | 'every'>): Schedule {
  const n = Math.round(Number(draft.every)) || 1;
  const none = { everyWeeks: undefined, everyMonths: undefined } as const;
  if (draft.frequency === 'weeks') {
    return { ...none, frequency: 'weekly', everyWeeks: n > 1 ? n : undefined };
  }
  if (draft.frequency !== 'months') return { ...none, frequency: draft.frequency };
  if (n === 3) return { ...none, frequency: 'quarterly' };
  if (n === 12) return { ...none, frequency: 'yearly' };
  return { ...none, frequency: 'monthly', everyMonths: n > 1 ? n : undefined };
}

/**
 * Whether the bill is still due on the same days: the form shows its next due day, and saving
 * that back would move a bill due on the 31st to the 28th for good after February.
 */
function sameSchedule(draft: Draft, bill: Bill): boolean {
  const schedule = scheduleOf(draft);
  return (
    schedule.frequency === bill.frequency &&
    monthlyCost(1, schedule) === monthlyCost(1, bill) &&
    dueDatesBetween(bill, draft.due, draft.due).length > 0
  );
}

/** Whether it's moving to another provider, which keeps the one it was with. */
export const switchesProvider = (provider: string, bill: Bill | null): bill is Bill =>
  !!bill?.provider && provider.trim() !== bill.provider;

/** The providers it was with, once it switches: the old one up to the day given. */
function switchedProvider(draft: Draft, bill: Bill, today: string): Partial<Bill> {
  const on = draft.switchedOn || today;
  const was = { name: bill.provider, from: bill.providerSince ?? null, to: on };
  // The quote was the old provider's
  return { pastProviders: [...(bill.pastProviders ?? []), was], providerSince: on, quote: null };
}

/** A new bill to set up from an email: what it says, and who its emails come from. */
export interface BillFromEmail {
  draft: Partial<Draft>;
  sender: string;
}

/** A new bill as an email describes it, for someone to check and add. */
export function draftFromEmail(
  email: BillEmail,
  reading: EmailReading | null,
  today: string,
): Partial<Draft> {
  const provider = reading?.provider ?? email.fromName;
  const price = reading?.newPrice;
  const amount = price?.amount ?? reading?.amount ?? null;
  return {
    name: provider.slice(0, BILL_NAME_MAX),
    provider: provider.slice(0, BILL_NAME_MAX),
    ...(amount !== null ? { amount: poundsForInput(amount) } : {}),
    ...(price ? { frequency: PERIOD_FREQUENCY[price.per] } : {}),
    due: reading?.dueDate ?? price?.from ?? today,
    contractEnd: reading?.renewalDate ?? '',
  };
}

export function toBill(draft: Draft, bill: Bill | null, today: string): BillDraft {
  const amount = parsePounds(draft.amount) ?? 0;
  const url = draft.accountUrl.trim();
  const unchanged = bill !== null && sameSchedule(draft, bill);
  return {
    ...(switchesProvider(draft.provider, bill) ? switchedProvider(draft, bill, today) : {}),
    name: draft.name.trim(),
    provider: draft.provider.trim(),
    category: draft.category.trim(),
    ...scheduleOf(draft),
    due: bill && unchanged ? bill.due : draft.due,
    scheduleFrom: bill && !unchanged ? today : (bill?.scheduleFrom ?? null),
    method: draft.method,
    prices: pricesAfter(bill, amount, draft.priceFrom, today),
    varies: draft.varies,
    accountUrl: url ? withScheme(url) : '',
    phone: draft.phone.trim(),
    reference: draft.reference.trim(),
    notes: draft.notes.trim(),
    contractStart: draft.contractStart || null,
    contractEnd: draft.contractEnd || null,
    minimumTermMonths: wholeOrNull(draft.minimumTermMonths),
    noticeDays: wholeOrNull(draft.noticeDays),
    exitFee: poundsOrNull(draft.exitFee),
    personId: draft.personId || null,
    paidFrom: draft.paidFrom.trim(),
  };
}
