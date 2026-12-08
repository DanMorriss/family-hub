import { Bill } from '../core/bill-models';
import { BillEmail } from '../core/bill-email-models';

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

/** An email for tests: from Aviva about a renewal quote, as Claude read it. */
export function testEmail(changes: Partial<BillEmail> = {}): BillEmail {
  return {
    id: 'e1',
    from: 'renewals@aviva.co.uk',
    fromName: 'Aviva',
    subject: 'Your renewal',
    sentAt: 'Tue, 8 Dec 2026 09:12:00 +0000',
    receivedAt: new Date(2026, 11, 8, 9, 12).getTime(),
    text: 'Your car insurance renews on 20 December for £652.00.',
    reading: {
      is_bill_email: true,
      provider: 'Aviva',
      summary: 'Your car insurance renews on 20 December for £652.00 a year.',
      action: 'renewal-quote',
      forwarded_from: null,
      amount: null,
      due_date: null,
      renewal_date: '2026-12-20',
      new_price: { amount: 652, per: 'year', from: '2026-12-20' },
    },
    ...changes,
  };
}
