import { testBill } from '../../testing/bills';
import { pricesAfter, toBill, toDraft } from './bill-draft';

const TODAY = '2026-12-08';

describe('bill form', () => {
  it('turns what was typed into a bill', () => {
    const draft = {
      ...toDraft(null, TODAY),
      name: ' Gym ',
      amount: '£1,024.5',
      accountUrl: 'gym.example/account',
      noticeDays: '30',
      exitFee: '45',
    };
    expect(toBill(draft, null, TODAY)).toMatchObject({
      name: 'Gym',
      prices: [{ from: null, amount: 102450 }],
      accountUrl: 'https://gym.example/account',
      noticeDays: 30,
      exitFee: 4500,
      minimumTermMonths: null,
      contractEnd: null,
    });
  });

  it('starts a new price from the day given, replacing any set to start later', () => {
    const bill = testBill({
      prices: [
        { from: null, amount: 4000 },
        { from: '2027-01-01', amount: 4500 },
      ],
    });
    expect(pricesAfter(bill, 4000, TODAY, TODAY)).toBe(bill.prices);
    expect(pricesAfter(bill, 4200, '2026-12-01', TODAY)).toEqual([
      { from: null, amount: 4000 },
      { from: '2026-12-01', amount: 4200 },
    ]);
  });

  it('keeps the day a bill is due on, unless its schedule changes', () => {
    const bill = testBill({ due: '2026-01-31' });
    const feb = '2026-02-10';
    const notes = { ...toDraft(bill, feb), notes: 'Paperless' };
    expect(notes.due).toBe('2026-02-28');
    expect(toBill(notes, bill, feb)).toMatchObject({ due: '2026-01-31', scheduleFrom: null });

    const moved = { ...toDraft(bill, feb), due: '2026-02-15' };
    expect(toBill(moved, bill, feb)).toMatchObject({ due: '2026-02-15', scheduleFrom: feb });
  });

  it('keeps the provider it switched from, with when, and drops its quote', () => {
    const bill = testBill({
      provider: 'Admiral',
      quote: { amount: 65200, renewsOn: '2027-01-02' },
    });
    const switched = { ...toDraft(bill, TODAY), provider: 'Aviva', switchedOn: '2027-01-02' };
    expect(toBill(switched, bill, TODAY)).toMatchObject({
      provider: 'Aviva',
      providerSince: '2027-01-02',
      pastProviders: [{ name: 'Admiral', from: null, to: '2027-01-02' }],
      quote: null,
    });
    // Anything else leaves the history and quote as they are
    const notes = toBill({ ...toDraft(bill, TODAY), notes: 'Paperless' }, bill, TODAY);
    expect('pastProviders' in notes || 'quote' in notes).toBe(false);
  });

  it('shows a bill as it is now, due next on its next day', () => {
    const bill = testBill({ due: '2026-01-15', exitFee: 2550 });
    expect(toDraft(bill, TODAY)).toMatchObject({
      amount: '50',
      due: '2026-12-15',
      exitFee: '25.50',
    });
  });
});
