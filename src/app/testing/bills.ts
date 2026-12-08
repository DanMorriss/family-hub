import { Bill } from '../core/bill-models';

/** A bill for tests: £50 a month by direct debit, due on the 1st, unless told otherwise. */
export function testBill(changes: Partial<Bill> = {}): Bill {
  return {
    id: 'b1',
    name: 'Broadband',
    provider: 'Wires Ltd',
    category: 'Home',
    frequency: 'monthly',
    due: '2026-01-01',
    method: 'direct-debit',
    prices: [{ from: null, amount: 5000 }],
    varies: false,
    accountUrl: '',
    phone: '',
    reference: '',
    notes: '',
    contractStart: null,
    contractEnd: null,
    minimumTermMonths: null,
    noticeDays: null,
    exitFee: null,
    personId: null,
    paidFrom: '',
    createdAt: new Date(2026, 0, 1).getTime(),
    updatedAt: new Date(2026, 0, 1).getTime(),
    ...changes,
  };
}
