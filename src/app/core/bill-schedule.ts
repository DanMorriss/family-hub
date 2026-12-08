import { Bill, BillFrequency, Payday } from './bill-models';
import { addDays, addMonths, daysBetween, parseIsoDate, toIsoDate } from './date-utils';

const MONTHS_APART: Record<Exclude<BillFrequency, 'weekly'>, number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

/**
 * The days a bill is due from `from` to `to`, both included, in order: counted from its `due`
 * day both ways, but never before its contract started.
 */
export function dueDatesBetween(bill: Bill, from: string, to: string): string[] {
  const start = bill.contractStart && bill.contractStart > from ? bill.contractStart : from;
  if (start > to) return [];
  const dates: string[] = [];
  if (bill.frequency === 'weekly') {
    for (let k = Math.ceil(daysBetween(bill.due, start) / 7); ; k++) {
      const date = addDays(bill.due, k * 7);
      if (date > to) break;
      dates.push(date);
    }
    return dates;
  }
  const step = MONTHS_APART[bill.frequency];
  const [dy, dm] = bill.due.split('-').map(Number);
  const [sy, sm] = start.split('-').map(Number);
  // One step early, as a shorter month can bring a date back before `start`
  for (let k = Math.floor(((sy - dy) * 12 + sm - dm) / step) - 1; ; k++) {
    const date = addMonths(bill.due, k * step);
    if (date > to) break;
    if (date >= start) dates.push(date);
  }
  return dates;
}

/** The next day it's due, from today on. */
export function nextDue(bill: Bill, today: string): string | null {
  return dueDatesBetween(bill, today, addMonths(today, 13))[0] ?? null;
}

/** Its price on a day: the last that had started by then. */
export function priceOn(bill: Bill, date: string): number {
  let amount = bill.prices[0]?.amount ?? 0;
  for (const price of bill.prices) {
    if (price.from === null || price.from <= date) amount = price.amount;
  }
  return amount;
}

/** Whether it was being paid on that day: its contract had started, if it has a start. */
export const paidOnDate = (bill: Bill, date: string): boolean =>
  !bill.contractStart || bill.contractStart <= date;

/** What an amount paid this often comes to in an average month, in pence. */
export function monthlyCost(amount: number, frequency: BillFrequency): number {
  if (frequency === 'weekly') return (amount * 52) / 12;
  return amount / MONTHS_APART[frequency];
}

/** When it renews: the contract's end, or for a yearly bill with none, its next due day. */
export function renewalDate(bill: Bill, today: string): string | null {
  if (bill.contractEnd) return bill.contractEnd;
  return bill.frequency === 'yearly' ? nextDue(bill, today) : null;
}

/** The last day to give notice to leave at the contract's end. */
export function noticeDeadline(bill: Bill): string | null {
  if (!bill.contractEnd || bill.noticeDays === null) return null;
  return addDays(bill.contractEnd, -bill.noticeDays);
}

/** A weekend day moves back to the Friday before, as banks pay. */
function workingDayOnOrBefore(date: Date): Date {
  const back = date.getDay() === 6 ? 1 : date.getDay() === 0 ? 2 : 0;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - back);
}

/** Payday in a month (0 is January). */
export function paydayIn(year: number, month: number, payday: Payday): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const day = payday.kind === 'day' ? Math.min(payday.day, lastDay) : lastDay;
  return toIsoDate(workingDayOnOrBefore(new Date(year, month, day)));
}

/** From the last payday, on or before today, up to the next: the next one is not included. */
export function paydayPeriod(payday: Payday, today: string): { start: string; end: string } {
  const date = parseIsoDate(today);
  // From last month's to the month after next's: a payday on the 1st falling on a weekend
  // moves back into the month before
  const paydays = [-1, 0, 1, 2].map((k) =>
    paydayIn(date.getFullYear(), date.getMonth() + k, payday),
  );
  const last = paydays.filter((p) => p <= today).length - 1;
  return { start: paydays[last], end: paydays[last + 1] };
}
