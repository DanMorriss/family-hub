import { testBill } from '../testing/bills';
import {
  dueDatesBetween,
  monthlyCost,
  nextDue,
  noticeDeadline,
  paydayIn,
  paydayPeriod,
  nextTermEnd,
  priceOn,
  quoteChange,
  renewalDate,
  scheduleLabel,
  withPrice,
} from './bill-schedule';
import { addMonths, daysBetween } from './date-utils';

const TODAY = '2026-12-08';

describe('bill schedule', () => {
  it('adds months, keeping to the end of a shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 2)).toBe('2027-02-15');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('counts a monthly bill on the 31st back and forth, as each month allows', () => {
    const bill = testBill({ due: '2026-03-31' });
    expect(dueDatesBetween(bill, '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('counts weekly, quarterly and yearly bills', () => {
    const weekly = testBill({ frequency: 'weekly', due: '2026-12-04' });
    expect(dueDatesBetween(weekly, '2026-11-25', '2026-12-12')).toEqual([
      '2026-11-27',
      '2026-12-04',
      '2026-12-11',
    ]);
    const quarterly = testBill({ frequency: 'quarterly', due: '2026-02-15' });
    expect(dueDatesBetween(quarterly, '2026-01-01', '2026-12-31')).toEqual([
      '2026-02-15',
      '2026-05-15',
      '2026-08-15',
      '2026-11-15',
    ]);
    const yearly = testBill({ frequency: 'yearly', due: '2027-03-01' });
    expect(nextDue(yearly, '2026-12-08')).toBe('2027-03-01');
  });

  it('starts no earlier than the contract', () => {
    const bill = testBill({ due: '2026-12-01', contractStart: '2026-10-10' });
    expect(dueDatesBetween(bill, '2026-08-01', '2026-12-31')).toEqual(['2026-11-01', '2026-12-01']);
  });

  it('knows the price on a day, from its history', () => {
    const bill = testBill({
      prices: [
        { from: null, amount: 4000 },
        { from: '2026-04-01', amount: 4500 },
        { from: '2027-01-01', amount: 5200 },
      ],
    });
    expect(priceOn(bill, '2025-06-01')).toBe(4000);
    expect(priceOn(bill, '2026-04-01')).toBe(4500);
    expect(priceOn(bill, '2026-12-08')).toBe(4500);
    expect(priceOn(bill, '2027-02-01')).toBe(5200);
  });

  it('adds a price from a day, replacing any set to start on or after it', () => {
    const bill = testBill({
      prices: [
        { from: null, amount: 4000 },
        { from: '2027-01-01', amount: 4500 },
      ],
    });
    expect(withPrice(bill, 4000, '2026-12-08')).toBe(bill.prices);
    expect(withPrice(bill, 4200, '2026-12-01')).toEqual([
      { from: null, amount: 4000 },
      { from: '2026-12-01', amount: 4200 },
    ]);
  });

  it('sets a renewal quote against the price before it', () => {
    const bill = testBill({
      frequency: 'yearly',
      prices: [{ from: null, amount: 54000 }],
      quote: { amount: 65200, renewsOn: '2027-01-02' },
    });
    expect(quoteChange(bill)).toEqual({ before: 54000, change: 11200 });
    expect(quoteChange(testBill())).toBeNull();
  });

  it('runs a renewed contract another term, or a year, from the renewal', () => {
    const quote = { amount: 65200, renewsOn: '2027-01-02' };
    expect(nextTermEnd(testBill({ contractEnd: '2027-01-02', quote }))).toBe('2028-01-02');
    expect(nextTermEnd(testBill({ contractEnd: '2027-01-02', minimumTermMonths: 24, quote }))).toBe(
      '2029-01-02',
    );
    // Already moved on by hand: it stays
    expect(nextTermEnd(testBill({ contractEnd: '2028-01-02', quote }))).toBe('2028-01-02');
    // Ended before the renewal: a term from the renewal
    expect(nextTermEnd(testBill({ contractEnd: '2026-12-20', quote }))).toBe('2028-01-02');
    expect(nextTermEnd(testBill({ quote }))).toBeNull();
  });

  it('spreads costs over an average month', () => {
    expect(monthlyCost(1200, { frequency: 'weekly' })).toBe(5200);
    expect(monthlyCost(1200, { frequency: 'weekly', everyWeeks: 2 })).toBe(2600);
    expect(monthlyCost(3000, { frequency: 'quarterly' })).toBe(1000);
    expect(monthlyCost(3000, { frequency: 'monthly', everyMonths: 6 })).toBe(500);
    expect(monthlyCost(60000, { frequency: 'yearly' })).toBe(5000);
  });

  it('counts bills every few weeks or months', () => {
    const fortnightly = testBill({ frequency: 'weekly', everyWeeks: 2, due: '2026-12-04' });
    expect(dueDatesBetween(fortnightly, '2026-11-01', '2026-12-31')).toEqual([
      '2026-11-06',
      '2026-11-20',
      '2026-12-04',
      '2026-12-18',
    ]);
    const twoMonthly = testBill({ everyMonths: 2, due: '2026-03-31' });
    expect(dueDatesBetween(twoMonthly, '2026-01-01', '2026-08-31')).toEqual([
      '2026-01-31',
      '2026-03-31',
      '2026-05-31',
      '2026-07-31',
    ]);
    expect(nextDue(twoMonthly, '2026-04-01')).toBe('2026-05-31');
    const biennial = testBill({ everyMonths: 24, due: '2025-06-01' });
    expect(nextDue(biennial, '2026-12-08')).toBe('2027-06-01');
    const yearly = testBill({ frequency: 'weekly', everyWeeks: 52, due: '2026-01-06' });
    expect(nextDue(yearly, '2026-01-07')).toBe('2027-01-05');
    // A count left from another frequency, or one that makes no sense, counts as every one
    expect(nextDue(testBill({ everyWeeks: 2, due: '2026-12-15' }), TODAY)).toBe('2026-12-15');
    expect(
      nextDue(testBill({ frequency: 'weekly', everyWeeks: -1, due: '2026-12-10' }), TODAY),
    ).toBe('2026-12-10');
  });

  it('says how often a bill is paid, and on which day of the month', () => {
    expect(scheduleLabel({ frequency: 'weekly' }, '2026-12-04')).toBe('Weekly');
    expect(scheduleLabel({ frequency: 'weekly', everyWeeks: 2 }, '2026-12-04')).toBe(
      'Every 2 weeks',
    );
    expect(scheduleLabel({ frequency: 'monthly' }, '2026-12-01')).toBe('Monthly, on the 1st');
    expect(scheduleLabel({ frequency: 'monthly' }, '2026-12-22')).toBe('Monthly, on the 22nd');
    expect(scheduleLabel({ frequency: 'monthly' }, '2026-12-13')).toBe('Monthly, on the 13th');
    expect(scheduleLabel({ frequency: 'quarterly' }, '2026-12-03')).toBe(
      'Every 3 months, on the 3rd',
    );
    expect(scheduleLabel({ frequency: 'monthly', everyMonths: 2 }, '2026-12-31')).toBe(
      'Every 2 months, on the 31st (or the last day)',
    );
    expect(scheduleLabel({ frequency: 'monthly' }, '2026-12-30', true)).toBe(
      'Monthly, on the 30th',
    );
    expect(scheduleLabel({ frequency: 'yearly' }, '2026-12-04')).toBe('Yearly');
  });

  it('knows when a bill renews and when notice must be given by', () => {
    const contract = testBill({ contractEnd: '2027-01-20', noticeDays: 30 });
    expect(renewalDate(contract, '2026-12-08')).toBe('2027-01-20');
    expect(noticeDeadline(contract)).toBe('2026-12-21');
    expect(renewalDate(testBill(), '2026-12-08')).toBeNull();
    const insurance = testBill({ frequency: 'yearly', due: '2026-03-14' });
    expect(renewalDate(insurance, '2026-12-08')).toBe('2027-03-14');
  });

  it('moves a payday on a weekend back to the Friday', () => {
    // 31 Jan 2027 is a Sunday; 30 May 2027 a Sunday
    expect(paydayIn(2027, 0, { kind: 'last-working-day' })).toBe('2027-01-29');
    expect(paydayIn(2027, 4, { kind: 'day', day: 30 })).toBe('2027-05-28');
    expect(paydayIn(2027, 1, { kind: 'day', day: 31 })).toBe('2027-02-26');
  });

  it('runs from the last payday to the next', () => {
    const payday = { kind: 'day', day: 25 } as const;
    expect(paydayPeriod(payday, '2026-12-08')).toEqual({ start: '2026-11-25', end: '2026-12-25' });
    // 25 Dec 2026 is a Friday
    expect(paydayPeriod(payday, '2026-12-25')).toEqual({ start: '2026-12-25', end: '2027-01-25' });
    // 1 Aug 2026 is a Saturday, so August's payday is Friday 31 July
    const first = { kind: 'day', day: 1 } as const;
    expect(paydayPeriod(first, '2026-07-31')).toEqual({ start: '2026-07-31', end: '2026-09-01' });
    expect(paydayPeriod(first, '2026-07-30')).toEqual({ start: '2026-07-01', end: '2026-07-31' });
  });
});
