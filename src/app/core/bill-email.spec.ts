import { testBill, testEmail } from '../testing/bills';
import {
  filingOf,
  matchingSender,
  emailText,
  htmlToText,
  linkParts,
  priceFor,
  readingFrom,
  senderKey,
  sentOn,
  suggestionsFor,
} from './bill-email';

describe('bill emails', () => {
  const reading = readingFrom(testEmail().reading)!;

  it("reads Claude's answer, in pence, leaving out what isn't usable", () => {
    expect(reading).toEqual({
      isBill: true,
      provider: 'Aviva',
      summary: 'Your car insurance renews on 20 December for £652.00 a year.',
      action: 'renewal-quote',
      forwardedFrom: null,
      amount: null,
      dueDate: null,
      renewalDate: '2026-12-20',
      newPrice: { amount: 65200, per: 'year', from: '2026-12-20' },
    });
    const odd = readingFrom({
      is_bill_email: true,
      action: 'pay now',
      amount: -4,
      due_date: '2026-02-30',
      new_price: { amount: 10, per: 'fortnight' },
      forwarded_from: ' Bills@Octopus.Energy ',
    });
    expect(odd).toMatchObject({
      action: 'none',
      amount: null,
      dueDate: null,
      newPrice: null,
      summary: '',
      forwardedFrom: 'bills@octopus.energy',
    });
    expect(readingFrom(undefined)).toBeNull();
    expect(readingFrom({ summary: 'no flag' })).toBeNull();
    expect(readingFrom({ is_bill_email: false, action: 'payment-due' })?.action).toBe('none');
  });

  it('remembers a sender by domain, or by address at a domain anyone can have', () => {
    expect(senderKey('Renewals@Aviva.co.uk')).toBe('aviva.co.uk');
    expect(senderKey('window.cleaner@gmail.com')).toBe('window.cleaner@gmail.com');
    const bill = testBill({ senders: ['aviva.co.uk', 'window.cleaner@gmail.com'] });
    expect(matchingSender(bill, 'renewals@aviva.co.uk')).toBe('aviva.co.uk');
    expect(matchingSender(bill, 'news@mail.aviva.co.uk')).toBe('aviva.co.uk');
    expect(matchingSender(bill, 'someone@notaviva.co.uk')).toBeNull();
    expect(matchingSender(bill, 'window.cleaner@gmail.com')).toBe('window.cleaner@gmail.com');
    expect(matchingSender(bill, 'someone.else@gmail.com')).toBeNull();
    // A whole address matches only itself
    const bob = testBill({ senders: ['bob@gmail.com'] });
    expect(matchingSender(bob, 'jane.bob@gmail.com')).toBeNull();
    expect(matchingSender(testBill(), 'renewals@aviva.co.uk')).toBeNull();
  });

  it('files an email under the bill whose sender is closest', () => {
    const home = testBill({ id: 'home', name: 'A home insurance', senders: ['aviva.co.uk'] });
    const car = testBill({ id: 'car', name: 'Car insurance', senders: ['car.aviva.co.uk'] });
    const email = (from: string) => testEmail({ from });
    expect(filingOf(email('quotes@car.aviva.co.uk'), [home, car], [])).toEqual({
      bill: car,
      sender: 'car.aviva.co.uk',
    });
    expect(filingOf(email('quotes@aviva.co.uk'), [home, car], [])?.bill).toBe(home);
  });

  it('finds the bill, from the original sender when a member forwarded it by hand', () => {
    const car = testBill({ id: 'car', name: 'Car insurance', senders: ['aviva.co.uk'] });
    const bills = [testBill(), car];
    expect(filingOf(testEmail(), bills, [])?.bill).toBe(car);
    const forwarded = testEmail({
      from: 'me@example.com',
      reading: { ...(testEmail().reading as object), forwarded_from: 'quotes@aviva.co.uk' },
    });
    expect(filingOf(forwarded, bills, ['Me@example.com'])?.bill).toBe(car);
    // Not from a member: its sender counts
    expect(filingOf(forwarded, bills, [])).toBeNull();
  });

  it('gives the day it was sent, or else arrived', () => {
    expect(sentOn(testEmail())).toBe('2026-12-08');
    expect(sentOn(testEmail({ sentAt: 'whenever' }))).toBe('2026-12-08');
  });

  it('shows HTML as text, with links, and runs nothing in it', () => {
    const html =
      '<style>p { color: red }</style><script>window.ran = true</script>' +
      '<p>Your bill is <b>£42.00</b>.</p><p>Pay it <a href="https://water.example/pay">here</a>' +
      ' or at <a href="https://water.example/account">https://water.example/account</a></p>' +
      '<table><tr><td>Due</td><td>9 Dec</td></tr></table><img src="https://track.example/x.gif">';
    expect(htmlToText(html)).toBe(
      'Your bill is £42.00.\n\nPay it here (https://water.example/pay) or at ' +
        'https://water.example/account\n\nDue 9 Dec',
    );
    expect((window as { ran?: boolean }).ran).toBeUndefined();
    expect(emailText(testEmail({ text: '', html: '<p>Hello</p>' }))).toBe('Hello');
    expect(emailText(testEmail())).toBe(testEmail().text);
  });

  it('finds web addresses in text, leaving off the full stop after one', () => {
    expect(linkParts('Pay at https://aviva.co.uk/pay. Thanks')).toEqual([
      { text: 'Pay at ', href: null },
      { text: 'https://aviva.co.uk/pay', href: 'https://aviva.co.uk/pay' },
      { text: '. Thanks', href: null },
    ]);
    expect(linkParts('No links')).toEqual([{ text: 'No links', href: null }]);
  });

  it('gives a price as often as the bill is paid', () => {
    const monthly = testBill();
    expect(priceFor(monthly, 60000, 'year')).toBe(5000);
    expect(priceFor(testBill({ frequency: 'yearly' }), 5000, 'month')).toBe(60000);
    expect(priceFor(monthly, 4200, 'month')).toBe(4200);
  });

  describe('suggestions', () => {
    const car = testBill({
      frequency: 'yearly',
      contractEnd: '2026-12-20',
      prices: [{ from: null, amount: 54000 }],
    });
    const today = '2026-12-08';
    const none = () => 0;

    it('a renewal quote, unless the bill has it already', () => {
      expect(suggestionsFor(car, reading, today, none)).toEqual([
        { kind: 'quote', quote: { amount: 65200, renewsOn: '2026-12-20' } },
      ]);
      const quoted = { ...car, quote: { amount: 65200, renewsOn: '2026-12-20' } };
      expect(suggestionsFor(quoted, reading, today, none)).toEqual([]);
    });

    it('a new contract end', () => {
      const later = { ...reading, renewalDate: '2027-01-05', newPrice: null };
      expect(suggestionsFor(car, later, today, none)).toEqual([
        { kind: 'contract-end', date: '2027-01-05' },
      ]);
    });

    it('a price change from a day, unless that is the price then', () => {
      const change = {
        ...reading,
        action: 'price-change' as const,
        renewalDate: null,
        newPrice: { amount: 6000, per: 'month' as const, from: '2027-01-01' },
      };
      expect(suggestionsFor(testBill(), change, today, none)).toEqual([
        { kind: 'price', amount: 6000, from: '2027-01-01' },
      ]);
      const same = { ...change, newPrice: { ...change.newPrice, amount: 5000 } };
      expect(suggestionsFor(testBill(), same, today, none)).toEqual([]);
    });

    it("what a bill that varies came to, on a day it's due", () => {
      const energy = testBill({ varies: true });
      const due = {
        ...reading,
        action: 'payment-due' as const,
        renewalDate: null,
        newPrice: null,
        amount: 8450,
        dueDate: '2027-01-01',
      };
      expect(suggestionsFor(energy, due, today, none)).toEqual([
        { kind: 'payment', due: '2027-01-01', amount: 8450 },
      ]);
      expect(suggestionsFor(energy, due, today, () => 8450)).toEqual([]);
      expect(suggestionsFor(energy, { ...due, dueDate: '2027-01-02' }, today, none)).toEqual([]);
      expect(suggestionsFor(testBill(), due, today, none)).toEqual([]);
    });
  });
});
