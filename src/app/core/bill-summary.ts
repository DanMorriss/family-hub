import { Bill, Payday } from './bill-models';
import {
  dueDatesBetween,
  monthlyCost,
  noticeDeadline,
  paidOnDate,
  paydayPeriod,
  priceOn,
  renewalDate,
} from './bill-schedule';
import { addDays, addMonths, toIsoDate } from './date-utils';

/** How far ahead the attention list looks, in days. */
export const PAY_SOON_DAYS = 3;
export const RENEWAL_SOON_DAYS = 28;
export const NOTICE_SOON_DAYS = 7;
/** A bill paid by hand and left unpaid is asked about for this long, in days. */
const OVERDUE_DAYS = 90;

/** One time a bill is due, and whether it's been paid. */
export interface Occurrence {
  bill: Bill;
  due: string;
  /** In pence. */
  amount: number;
  /** Taken automatically (direct debit, standing order, card) rather than paid by hand. */
  auto: boolean;
  paid: boolean;
  /** Paid by hand, due within a few days or overdue, and not yet paid. */
  needsPaying: boolean;
  todoId: string | null;
}

export type OccurrenceOf = (bill: Bill, due: string) => Occurrence;

export type AttentionItem =
  | { kind: 'pay'; date: string; bill: Bill; occurrence: Occurrence; overdue: boolean }
  | { kind: 'renewal'; date: string; bill: Bill; renewsOn: string }
  | { kind: 'notice'; date: string; bill: Bill; renewsOn: string };

const within = (date: string | null, from: string, to: string) =>
  date !== null && date >= from && date <= to;

/** Payments that need paying, renewals and notice deadlines coming up, soonest first. */
export function attentionItems(
  bills: readonly Bill[],
  occurrenceOf: OccurrenceOf,
  today: string,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const bill of bills) {
    if (bill.method === 'manual') {
      // Not the times it was due before it was added, or before its schedule changed
      const from = [
        toIsoDate(new Date(bill.createdAt)),
        bill.scheduleFrom ?? '',
        addDays(today, -OVERDUE_DAYS),
      ].reduce((a, b) => (a > b ? a : b));
      for (const due of dueDatesBetween(bill, from, addDays(today, PAY_SOON_DAYS))) {
        const occurrence = occurrenceOf(bill, due);
        if (occurrence.needsPaying) {
          items.push({ kind: 'pay', date: due, bill, occurrence, overdue: due < today });
        }
      }
    }
    const renews = renewalDate(bill, today);
    if (within(renews, today, addDays(today, RENEWAL_SOON_DAYS))) {
      items.push({ kind: 'renewal', date: renews!, bill, renewsOn: renews! });
    }
    const notice = noticeDeadline(bill);
    if (within(notice, today, addDays(today, NOTICE_SOON_DAYS))) {
      items.push({ kind: 'notice', date: notice!, bill, renewsOn: bill.contractEnd! });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** A bill whose price went up over the last year. */
export interface PriceRise {
  bill: Bill;
  before: number;
  now: number;
  /** What the rise adds over a year, in pence. */
  perYear: number;
}

export interface BillTotals {
  /** What everything costs in an average month, in pence. */
  monthly: number;
  yearly: number;
  /** The same a year ago, of the bills being paid then. */
  monthlyYearAgo: number;
  /** The biggest rises first. */
  rises: PriceRise[];
}

export function billTotals(bills: readonly Bill[], today: string): BillTotals {
  const yearAgo = addMonths(today, -12);
  let monthly = 0;
  let monthlyYearAgo = 0;
  const rises: PriceRise[] = [];
  for (const bill of bills) {
    const now = priceOn(bill, today);
    if (paidOnDate(bill, today)) monthly += monthlyCost(now, bill.frequency);
    if (!paidOnDate(bill, yearAgo)) continue;
    const before = priceOn(bill, yearAgo);
    monthlyYearAgo += monthlyCost(before, bill.frequency);
    if (now > before) {
      rises.push({ bill, before, now, perYear: monthlyCost(now - before, bill.frequency) * 12 });
    }
  }
  rises.sort((a, b) => b.perYear - a.perYear);
  return { monthly, yearly: monthly * 12, monthlyYearAgo, rises };
}

export interface BillCategory {
  name: string;
  /** A to Z by name. */
  bills: Bill[];
  /** In pence, an average month. */
  monthly: number;
}

/** A bill's category, or Other if it has none. */
export const categoryOf = (bill: Bill): string => bill.category.trim() || 'Other';

/** The bills in their categories, A to Z, with what each category costs a month. */
export function billCategories(bills: readonly Bill[], today: string): BillCategory[] {
  const byName = new Map<string, BillCategory>();
  for (const bill of bills) {
    const name = categoryOf(bill);
    const category = byName.get(name) ?? { name, bills: [], monthly: 0 };
    category.bills.push(bill);
    if (paidOnDate(bill, today))
      category.monthly += monthlyCost(priceOn(bill, today), bill.frequency);
    byName.set(name, category);
  }
  const sorted = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  sorted.forEach((c) => c.bills.sort((a, b) => a.name.localeCompare(b.name)));
  return sorted;
}

export interface PaydaySummary {
  start: string;
  /** The next payday, which isn't included. */
  end: string;
  /** Everything due from this payday to the next, in order. */
  occurrences: Occurrence[];
  total: number;
  /** Not yet paid or taken. */
  stillToGo: number;
}

/** What goes out from the last payday to the next. */
export function paydaySummary(
  bills: readonly Bill[],
  occurrenceOf: OccurrenceOf,
  payday: Payday,
  today: string,
): PaydaySummary {
  const { start, end } = paydayPeriod(payday, today);
  const occurrences = bills
    .flatMap((bill) =>
      dueDatesBetween(bill, start, addDays(end, -1)).map((due) => occurrenceOf(bill, due)),
    )
    .sort((a, b) => a.due.localeCompare(b.due) || a.bill.name.localeCompare(b.bill.name));
  const total = occurrences.reduce((sum, o) => sum + o.amount, 0);
  const stillToGo = occurrences.filter((o) => !o.paid).reduce((sum, o) => sum + o.amount, 0);
  return { start, end, occurrences, total, stillToGo };
}
