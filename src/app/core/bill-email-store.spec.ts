import { TestBed } from '@angular/core/testing';
import { testBill, testEmail } from '../testing/bills';
import { BillEmailStore } from './bill-email-store';
import { BillStore } from './bill-store';
import { LocalRecords } from './local-records';

describe('BillEmailStore', () => {
  let store: BillEmailStore;

  beforeEach(() => {
    store = TestBed.inject(BillEmailStore);
    const emails = TestBed.inject(LocalRecords).collection('bill-email');
    emails.put('old', testEmail({ id: 'old', receivedAt: 1 }));
    emails.put('e1', testEmail());
  });

  it('keeps emails newest first, and marks them dealt with', () => {
    expect(store.emails().map((e) => e.id)).toEqual(['e1', 'old']);
    store.setHandled(store.byId('e1')!, true);
    expect(store.byId('e1')?.handled).toBe(true);
  });

  it('deletes an email, and Undo puts it back', () => {
    const removed = store.remove('e1')!;
    expect(store.byId('e1')).toBeUndefined();
    store.restore(removed);
    expect(store.byId('e1')?.subject).toBe('Your renewal');
  });

  it("files a sender's emails under one bill only", () => {
    const bills = TestBed.inject(BillStore);
    const { id: _i, createdAt: _c, updatedAt: _u, ...draft } = testBill();
    const one = bills.add({ ...draft, name: 'Car insurance' });
    const two = bills.add({ ...draft, name: 'Home insurance' });
    bills.addSender(one, 'aviva.co.uk');
    bills.addSender(two, 'aviva.co.uk');
    expect(bills.byId(one.id)?.senders).toEqual([]);
    expect(bills.byId(two.id)?.senders).toEqual(['aviva.co.uk']);
    bills.removeSender(bills.byId(two.id)!, 'aviva.co.uk');
    expect(bills.byId(two.id)?.senders).toEqual([]);
  });
});
