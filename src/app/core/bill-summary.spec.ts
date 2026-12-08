import { testBill } from '../testing/bills';
import { Bill } from './bill-models';
import { priceOn } from './bill-schedule';
import {
  Occurrence,
  attentionItems,
  billCategories,
  billTotals,
  paydaySummary,
} from './bill-summary';

const TODAY = '2026-12-08';

/** Nothing has been ticked off: paid by hand is unpaid; taken automatically, paid once due. */
const unticked = (bill: Bill, due: string): Occurrence => {
  const auto = bill.method !== 'manual';
  return {
    bill,
    due,
    amount: priceOn(bill, due),
    auto,
    paid: auto && due <= TODAY,
    needsPaying: !auto && due <= '2026-12-11',
    todoId: null,
  };
};

describe('bill summaries', () => {
  it('lists what to pay by hand, renewals and notice deadlines, soonest first', () => {
    const items = attentionItems(
      [
        testBill({
          id: 'water',
          name: 'Water',
          method: 'manual',
          due: '2026-12-10',
          createdAt: new Date(2026, 10, 15).getTime(),
        }),
        // Added on 5 Dec: 1 Dec was before then, so isn't asked about
        testBill({
          id: 'window',
          name: 'Window cleaner',
          method: 'manual',
          due: '2026-12-01',
          createdAt: new Date(2026, 11, 5).getTime(),
        }),
        testBill({ id: 'gym', name: 'Gym', contractEnd: '2027-01-02', noticeDays: 20 }),
        testBill({ id: 'car', name: 'Car insurance', frequency: 'yearly', due: '2027-02-01' }),
      ],
      unticked,
      TODAY,
    );
    expect(items.map((i) => `${i.kind} ${i.bill.id} ${i.date}`)).toEqual([
      'pay water 2026-12-10',
      'notice gym 2026-12-13',
      'renewal gym 2027-01-02',
    ]);
  });

  it("doesn't ask about times before a bill's schedule changed", () => {
    const moved = testBill({ method: 'manual', due: '2026-12-01', scheduleFrom: '2026-11-20' });
    const items = attentionItems([moved], unticked, TODAY);
    expect(items.map((i) => i.date)).toEqual(['2026-12-01']);
  });

  it('says an unpaid bill is overdue', () => {
    const late = testBill({
      method: 'manual',
      due: '2026-11-20',
      createdAt: new Date(2026, 10, 1).getTime(),
    });
    const items = attentionItems([late], unticked, TODAY);
    expect(items.map((i) => i.kind === 'pay' && i.overdue)).toEqual([true]);
  });

  it('totals the month and year, and finds what went up', () => {
    const totals = billTotals(
      [
        testBill({
          prices: [
            { from: null, amount: 4000 },
            { from: '2026-06-01', amount: 5000 },
          ],
        }),
        testBill({
          id: 'tv',
          name: 'TV licence',
          frequency: 'yearly',
          prices: [{ from: null, amount: 18000 }],
        }),
        // Started this year: not part of a year ago
        testBill({
          id: 'new',
          contractStart: '2026-09-01',
          prices: [{ from: null, amount: 1000 }],
        }),
      ],
      TODAY,
    );
    expect(totals.monthly).toBe(5000 + 1500 + 1000);
    expect(totals.yearly).toBe(7500 * 12);
    expect(totals.monthlyYearAgo).toBe(4000 + 1500);
    expect(totals.rises.map((r) => [r.bill.id, r.before, r.now, r.perYear])).toEqual([
      ['b1', 4000, 5000, 12000],
    ]);
  });

  it('groups bills by category, A to Z, those without one in Other', () => {
    const categories = billCategories(
      [
        testBill({ id: 'a', name: 'Water', category: 'Utilities' }),
        testBill({ id: 'b', name: 'Energy', category: 'Utilities' }),
        testBill({ id: 'c', name: 'Netflix', category: '' }),
        testBill({ id: 'd', name: 'Rent', category: 'Home' }),
      ],
      TODAY,
    );
    expect(categories.map((c) => [c.name, c.bills.map((b) => b.name), c.monthly])).toEqual([
      ['Home', ['Rent'], 5000],
      ['Other', ['Netflix'], 5000],
      ['Utilities', ['Energy', 'Water'], 10000],
    ]);
  });

  it('adds up what goes out from one payday to the next, and what is still to go', () => {
    const summary = paydaySummary(
      [
        testBill({
          id: 'rent',
          name: 'Rent',
          due: '2026-12-01',
          prices: [{ from: null, amount: 90000 }],
        }),
        testBill({
          id: 'phone',
          name: 'Phone',
          due: '2026-12-20',
          prices: [{ from: null, amount: 2000 }],
        }),
        testBill({ id: 'paper', name: 'Paper', method: 'manual', due: '2026-12-05' }),
      ],
      unticked,
      { kind: 'day', day: 28 },
      TODAY,
    );
    expect([summary.start, summary.end]).toEqual(['2026-11-27', '2026-12-28']);
    expect(summary.occurrences.map((o) => o.bill.id)).toEqual(['rent', 'paper', 'phone']);
    expect(summary.total).toBe(90000 + 5000 + 2000);
    expect(summary.stillToGo).toBe(5000 + 2000);
  });
});
