import { TestBed } from '@angular/core/testing';
import { BillEmail } from '../../core/bill-email-models';
import { BillEmailStore } from '../../core/bill-email-store';
import { BillStore } from '../../core/bill-store';
import { addDays } from '../../core/date-utils';
import { LocalRecords } from '../../core/local-records';
import { ServerCallFailed, ServerFunctions } from '../../shared/server-functions';
import { testEmail } from '../../testing/bills';
import { BillsPage, billDraft, openBillsPage } from '../../testing/bills-page';

describe('Bills page: emails', () => {
  let p: BillsPage;
  let bills: BillStore;
  let emails: BillEmailStore;
  let car: string;

  /** As api/inbound-email.ts stores one. */
  const arrive = (email: BillEmail) =>
    TestBed.inject(LocalRecords).collection('bill-email').put(email.id, email);

  beforeEach(async () => {
    bills = TestBed.inject(BillStore);
    emails = TestBed.inject(BillEmailStore);
    car = bills.add(
      billDraft({
        name: 'Car insurance',
        category: 'Insurance',
        frequency: 'yearly',
        due: addDays(bills.today, 30),
        prices: [{ from: null, amount: 54000 }],
        senders: ['aviva.co.uk'],
      }),
    ).id;
    arrive(testEmail({ id: 'quote', receivedAt: 2 }));
    arrive(
      testEmail({
        id: 'water',
        from: 'bills@water.example',
        fromName: 'Thames Water',
        subject: 'Your bill',
        receivedAt: 1,
        reading: {
          is_bill_email: true,
          provider: 'Thames Water',
          summary: 'Your water bill of £42.00 is due on 9 January.',
          action: 'payment-due',
          forwarded_from: null,
          amount: 42,
          due_date: '2027-01-09',
          renewal_date: null,
          new_price: null,
        },
      }),
    );
    p = await openBillsPage();
  });

  afterEach(() => p.close());

  const open = async (id: string) => {
    p.el<HTMLButtonElement>(`#open-email-${id}`).click();
    await p.settle();
  };

  it('lists the emails waiting, with their bill and what they ask for', () => {
    expect(p.all('app-bill-emails li')).toEqual([
      expect.stringMatching(/^Your renewal Car insurance · 8 Dec Renewal quote$/),
      expect.stringMatching(/^Your bill New sender: Thames Water · 8 Dec Payment due$/),
    ]);
  });

  it('opens an email on its subject, and suggests changes to its bill', async () => {
    await open('quote');
    expect(document.activeElement?.id).toBe('email-subject');
    expect(p.el('.email-sheet .summary').textContent).toContain('renews on 20 December');
    expect(p.all('.suggestions li > span')).toEqual([
      'Renewal quote: £652.00 from 20 Dec 2026',
      'The contract ends 20 Dec 2026',
    ]);
    p.button('Make this change', p.el('.suggestions')).click();
    await p.settle();
    expect(bills.byId(car)?.quote).toEqual({ amount: 65200, renewsOn: '2026-12-20' });
    expect(document.activeElement?.textContent).toContain('The contract ends');
  });

  it('files an email from a new sender under a bill, with all its emails', async () => {
    await open('water');
    const select = p.el<HTMLSelectElement>('#email-bill');
    select.value = car;
    select.dispatchEvent(new Event('change'));
    await p.settle();
    p.button('File it').click();
    await p.settle();
    expect(bills.byId(car)?.senders).toEqual(['aviva.co.uk', 'water.example']);
    expect(document.activeElement?.id).toBe('email-bill');
    expect(p.el('app-bill-emails').textContent).not.toContain('New sender');
  });

  it('sets up a new bill from an email, filing its emails there', async () => {
    await open('water');
    p.button('Set up a new bill').click();
    await p.settle();
    expect(p.el<HTMLInputElement>('#bill-name').value).toBe('Thames Water');
    expect(p.el<HTMLInputElement>('#bill-amount').value).toBe('42');
    expect(p.el<HTMLInputElement>('#bill-due').value).toBe('2027-01-09');
    p.el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
    await p.settle();
    const water = bills.bills().find((b) => b.name === 'Thames Water')!;
    expect(water.senders).toEqual(['water.example']);
    expect(p.el('app-bill-emails').textContent).toContain('Thames Water · 8 Dec');
  });

  it('marks one done, so it leaves the list and focus moves to the next', async () => {
    await open('quote');
    p.button('Done').click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('open-email-water'));
    expect(emails.byId('quote')?.handled).toBe(true);
    expect(p.page().querySelector('#open-email-quote')).toBeNull();
  });

  it('deletes one, with Undo', async () => {
    await open('water');
    p.button('Delete', p.el('.email-sheet')).click();
    await vi.waitFor(() => expect(document.activeElement?.classList).toContain('undo-button'));
    expect(emails.byId('water')).toBeUndefined();
    p.el<HTMLButtonElement>('.undo-button').click();
    await p.settle();
    expect(emails.byId('water')?.subject).toBe('Your bill');
  });

  it("lists a bill's emails in its sheet, and stops filing a sender's there", async () => {
    p.el<HTMLButtonElement>(`#open-bill-${car}`).click();
    await p.settle();
    expect(p.all('app-bill-email-list summary')).toEqual(['Your renewal 8 Dec 2026']);
    p.button('Stop', p.el('app-bill-email-list')).click();
    await p.settle();
    expect(bills.byId(car)?.senders).toEqual([]);
    expect(document.activeElement?.id).toBe('bill-emails-heading');
  });

  it("lays out an email's text in the bill's sheet only once it's opened", async () => {
    p.el<HTMLButtonElement>(`#open-bill-${car}`).click();
    await p.settle();
    expect(p.page().querySelector('app-bill-email-list app-email-text')).toBeNull();
    p.el('app-bill-email-list summary').click();
    await p.settle();
    expect(p.el('app-bill-email-list app-email-text').textContent).toContain(
      'renews on 20 December',
    );
  });

  it('un-files an email filed by its domain, from a subdomain', async () => {
    arrive(testEmail({ id: 'sub', from: 'renewals@mail.aviva.co.uk', receivedAt: 3 }));
    await p.settle();
    await open('sub');
    expect(p.el('#email-bill-hint').textContent).toContain('Every email from aviva.co.uk');
    const select = p.el<HTMLSelectElement>('#email-bill');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    await p.settle();
    p.button('File it').click();
    await p.settle();
    expect(bills.byId(car)?.senders).toEqual([]);
    expect(p.el('.email-sheet [aria-live]').textContent).toBe('Not filed under a bill.');
  });

  it('closes an email deleted on another device, focusing the one in its place', async () => {
    await open('quote');
    TestBed.inject(LocalRecords).collection('bill-email').remove('quote');
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('open-email-water'));
    expect(p.el<HTMLDialogElement>('dialog.email-sheet').open).toBe(false);
  });

  it('shows the forwarding address, or why it can’t', async () => {
    const server = TestBed.inject(ServerFunctions);
    const post = vi.spyOn(server, 'post').mockRejectedValueOnce(new ServerCallFailed('sign-in'));
    p.button('Show the address').focus();
    p.button('Show the address').click();
    await p.settle();
    expect(p.el('app-bill-email-address .error').textContent).toContain('Sign in');
    expect(document.activeElement?.id).toBe('show-email-address');
    post.mockResolvedValueOnce({ address: 'abc+token@inbound.postmarkapp.com' });
    p.button('Show the address').click();
    await p.settle();
    expect(p.el<HTMLInputElement>('#email-address').value).toBe(
      'abc+token@inbound.postmarkapp.com',
    );
    expect(document.activeElement?.id).toBe('email-address');
  });

  it('keeps focus on the button while it works, and gets a new address', async () => {
    const post = vi.spyOn(TestBed.inject(ServerFunctions), 'post');
    let answer: (body: unknown) => void = () => undefined;
    post.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const show = p.button('Show the address');
    show.focus();
    show.click();
    await p.settle();
    expect(document.activeElement).toBe(show);
    expect(show.textContent).toContain('Getting the address…');
    expect(show.getAttribute('aria-disabled')).toBe('true');
    answer({ address: 'abc+old@inbound.postmarkapp.com' });
    await p.settle();
    post.mockResolvedValueOnce({ address: 'abc+new@inbound.postmarkapp.com' });
    p.el('app-bill-email-address details:last-of-type summary').click();
    await p.settle();
    p.button('Get a new address', p.el('app-bill-email-address details:last-of-type')).click();
    await p.settle();
    expect(post).toHaveBeenLastCalledWith('/api/email-address', { renew: true });
    expect(p.el<HTMLInputElement>('#email-address').value).toBe('abc+new@inbound.postmarkapp.com');
    expect(document.activeElement?.id).toBe('email-address');
    expect(p.el('app-bill-email-address [aria-live]').textContent).toContain('no longer works');
  });
});
