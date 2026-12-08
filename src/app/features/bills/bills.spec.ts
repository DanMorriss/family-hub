import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BillDraft, BillStore } from '../../core/bill-store';
import { priceOn } from '../../core/bill-schedule';
import { addDays, addMonths } from '../../core/date-utils';
import { TodoStore } from '../../core/todo-store';
import { UndoBar } from '../../shared/undo-bar';
import { AccountService } from '../../sync/account.service';
import { testBill } from '../../testing/bills';
import { Bills } from './bills';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page with the Undo bar beside it, as the app shell has. */
@Component({
  imports: [Bills, UndoBar],
  template: `<main>
      <h1 hidden>Shell</h1>
      <app-bills />
    </main>
    <app-undo-bar />`,
})
class Host {}

function draft(changes: Partial<BillDraft>): BillDraft {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = testBill();
  return { ...rest, ...changes };
}

describe('Bills page', () => {
  let fixture: ComponentFixture<Host>;
  let store: BillStore;

  beforeEach(async () => {
    store = TestBed.inject(BillStore);
    store.add(draft({ name: 'Broadband', category: 'Home', due: store.today }));
    store.add(
      draft({ name: 'Window cleaner', category: 'Home', method: 'manual', due: store.today }),
    );
    store.add(draft({ name: 'Paper round', category: '', method: 'manual', due: store.today }));
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    await settle();
  });

  afterEach(() => fixture.nativeElement.remove());

  const page = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => page().querySelector<T>(selector)!;
  const all = (selector: string) =>
    [...page().querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const button = (text: string, within = page()) =>
    [...within.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
  const idOf = (name: string) => store.bills().find((b) => b.name === name)!.id;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await wait(0);
    await fixture.whenStable();
  }

  async function type(selector: string, value: string): Promise<void> {
    const input = el<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  it('shows the bills by category, with those to pay by hand marked', () => {
    expect(all('.bill-section h2')).toEqual(['Home £100.00 a month', 'Other £50.00 a month']);
    expect(all('.subtitle')).toEqual(['£150.00 a month · £1,800.00 a year']);
    const needs = [...page().querySelectorAll('app-bill-row')]
      .filter((row) => row.querySelector('.tag.alert'))
      .map((row) => row.querySelector('.bill-name')?.textContent?.trim());
    expect(needs).toEqual(['Window cleaner', 'Paper round']);
  });

  it('marking one paid takes it off the list and moves focus to the next', async () => {
    button('Mark paid', el('app-bill-attention')).click();
    await settle();
    expect(all('app-bill-attention li .bill-link')).toEqual(['Window cleaner']);
    expect(document.activeElement?.textContent?.trim()).toBe('Window cleaner');
    expect(el('app-bill-attention [aria-live]').textContent).toContain('Paper round marked paid.');
  });

  it('adds a todo for one, linked to its payment', async () => {
    const todos = TestBed.inject(TodoStore);
    const item = el(`#pay-${idOf('Window cleaner')}-${store.today}`);
    button('Add as a todo', item).click();
    await settle();
    expect(todos.todos().map((t) => t.title)).toEqual([
      expect.stringMatching(/^Pay Window cleaner £50\.00 by /),
    ]);
    expect(item.textContent).toContain('On the todo list');
    expect(document.activeElement).toBe(item.querySelector('.button.primary'));

    todos.setDone(todos.todos()[0].id, true);
    await settle();
    expect(all('app-bill-attention li .bill-link')).toEqual(['Paper round']);
  });

  it('adds a bill from the sheet, refusing it without a name or a proper amount', async () => {
    button('Add bill').click();
    await settle();
    expect(el<HTMLDialogElement>('dialog.bill-sheet').open).toBe(true);
    await type('#bill-amount', '12.345');
    el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
    await settle();
    expect(el('#bill-name-error').textContent).toContain('Say what the bill is for.');
    expect(el('#bill-amount-error').textContent).toContain('Enter an amount in pounds');
    expect(document.activeElement?.id).toBe('bill-name');

    await type('#bill-name', 'Netflix');
    await type('#bill-amount', '£10.99');
    await type('#bill-category', 'Subscriptions');
    el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
    await settle();
    expect(el<HTMLDialogElement>('dialog.bill-sheet').open).toBe(false);
    const netflix = store.byId(idOf('Netflix'))!;
    expect(netflix).toMatchObject({
      category: 'Subscriptions',
      prices: [{ from: null, amount: 1099 }],
    });
    expect(all('.bill-section h2 ')).toContain('Subscriptions £10.99 a month');
  });

  it('keeps the old price when the amount changes, from the day given', async () => {
    el<HTMLButtonElement>(`#open-bill-${idOf('Broadband')}`).click();
    await settle();
    expect(page().querySelector('#bill-price-from')).toBeNull();
    await type('#bill-amount', '55');
    await type('#bill-price-from', '2026-01-01');
    el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
    await settle();
    const bill = store.byId(idOf('Broadband'))!;
    expect(bill.prices).toEqual([
      { from: null, amount: 5000 },
      { from: '2026-01-01', amount: 5500 },
    ]);
    expect(priceOn(bill, store.today)).toBe(5500);
    // Focus goes back to the bill it was open on, once the dialog's close event has come
    await vi.waitFor(() => expect(document.activeElement?.id).toBe(`open-bill-${bill.id}`));
  });

  it('deleting from the sheet puts focus on Undo, which brings it back', async () => {
    el<HTMLButtonElement>(`#open-bill-${idOf('Broadband')}`).click();
    await settle();
    button('Delete', el('.sheet-actions')).click();
    await settle();
    expect(store.bills().map((b) => b.name)).not.toContain('Broadband');
    expect(document.activeElement?.classList).toContain('undo-button');
    el<HTMLButtonElement>('.undo-button').click();
    await settle();
    expect(store.bills().map((b) => b.name)).toContain('Broadband');
  });

  it('renames a category, keeping focus on its Rename button', async () => {
    el<HTMLButtonElement>('#rename-0').click();
    await settle();
    await type('#category-name', '');
    el<HTMLInputElement>('#category-name').form!.requestSubmit();
    await settle();
    expect(el('#category-name-error').textContent).toContain('Give the category a name.');

    await type('#category-name', 'Very old house');
    el<HTMLInputElement>('#category-name').form!.requestSubmit();
    await settle();
    // Now after Other, A to Z
    expect(all('.bill-section h2')).toEqual([
      'Other £50.00 a month',
      'Very old house £100.00 a month',
    ]);
    expect(document.activeElement?.id).toBe('rename-1');
  });

  it('shows no bills to someone who is not an adult in the household', async () => {
    const account = TestBed.inject(AccountService);
    account.user.set({ userId: 'kid', email: 'kid@example.com' });
    account.household.set({
      id: 'h',
      name: 'Home',
      joinCode: 'K7PM3QXR',
      members: ['me@example.com', 'kid@example.com'],
      adults: ['me@example.com'],
    });
    await settle();
    expect(page().querySelector('.bill-section')).toBeNull();
    expect(el('.notice').textContent).toContain('Only the household’s adults');
    // And they leave this device
    expect(store.bills()).toEqual([]);
  });

  describe('renewals', () => {
    let insurance: string;

    beforeEach(async () => {
      const bill = store.add(
        draft({
          name: 'Car insurance',
          provider: 'Admiral',
          category: 'Insurance',
          frequency: 'yearly',
          due: addDays(store.today, 10),
          prices: [{ from: null, amount: 54000 }],
        }),
      );
      insurance = bill.id;
      await settle();
    });

    const renewal = () => el(`#renewal-${insurance}-${addDays(store.today, 10)}`);

    it('adds a todo to shop around, moving focus to the bill', async () => {
      button('Shop around', renewal()).click();
      await settle();
      expect(TestBed.inject(TodoStore).todos()[0].title).toMatch(/^Shop around for Car insurance/);
      expect(renewal().textContent).toContain('Shopping around is on the todo list');
      expect(document.activeElement).toBe(renewal().querySelector('.bill-link'));
    });

    it('accepts a quote, with Undo', async () => {
      store.setQuote(store.byId(insurance)!, {
        amount: 65200,
        renewsOn: addDays(store.today, 10),
      });
      await settle();
      expect(renewal().textContent).toContain('Quote +£112.00 (+21%)');
      button('Accept quote', renewal()).click();
      await settle();
      expect(priceOn(store.byId(insurance)!, addDays(store.today, 10))).toBe(65200);
      expect(document.activeElement?.classList).toContain('undo-button');
      el<HTMLButtonElement>('.undo-button').click();
      await settle();
      expect(store.byId(insurance)?.quote?.amount).toBe(65200);
    });

    it('adds a quote in the sheet with Enter, without saving the bill', async () => {
      el<HTMLButtonElement>(`#open-bill-${insurance}`).click();
      await settle();
      await type('#quote-amount', '652');
      el('#quote-amount').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await settle();
      expect(el<HTMLDialogElement>('dialog.bill-sheet').open).toBe(true);
      expect(el('.renewal .quote').textContent).toContain('+£112.00 (+21%) on £540.00 now');
      expect(document.activeElement?.id).toBe('accept-quote');
    });

    /** The sheet open on a bill renewing today, with a quote from today. */
    async function openRenewingToday(): Promise<string> {
      const { id } = store.add(
        draft({
          name: 'Home insurance',
          frequency: 'yearly',
          contractEnd: store.today,
          quote: { amount: 30000, renewsOn: store.today },
          prices: [{ from: null, amount: 25000 }],
        }),
      );
      await settle();
      el<HTMLButtonElement>(`#open-bill-${id}`).click();
      await settle();
      return id;
    }

    it('accepts a quote in the sheet, with Undo there, and Save keeps it', async () => {
      const id = await openRenewingToday();
      el<HTMLButtonElement>('#accept-quote').click();
      await settle();
      expect(document.activeElement?.id).toBe('undo-accept');
      el<HTMLButtonElement>('#undo-accept').click();
      await settle();
      expect(store.byId(id)).toMatchObject({ contractEnd: store.today, quote: { amount: 30000 } });
      expect(document.activeElement?.id).toBe('accept-quote');
      el<HTMLButtonElement>('#accept-quote').click();
      await settle();
      el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
      await settle();
      const saved = store.byId(id)!;
      expect(saved.contractEnd).toBe(addMonths(store.today, 12));
      expect(priceOn(saved, store.today)).toBe(30000);
    });

    it('removes a quote, moving focus to the field for another', async () => {
      await openRenewingToday();
      button('Remove quote').click();
      await settle();
      expect(document.activeElement?.id).toBe('quote-amount');
    });

    it('adds a shop-around todo from the sheet, moving focus to the renewal', async () => {
      await openRenewingToday();
      button('Add a shop-around todo').click();
      await settle();
      expect(el('.renewal').textContent).toContain('Shopping around is on the todo list');
      expect(document.activeElement?.id).toBe('renewal-heading');
    });

    it('moves focus to the quote field that is wrong', async () => {
      el<HTMLButtonElement>(`#open-bill-${insurance}`).click();
      await settle();
      await type('#quote-amount', '652');
      await type('#quote-from', '');
      button('Add quote').click();
      await settle();
      expect(el('#quote-from-error').textContent).toContain('the new price starts');
      expect(document.activeElement?.id).toBe('quote-from');
    });

    it('keeps the provider it switched from', async () => {
      el<HTMLButtonElement>(`#open-bill-${insurance}`).click();
      await settle();
      expect(page().querySelector('#bill-switched-on')).toBeNull();
      await type('#bill-provider', 'Aviva');
      await type('#bill-switched-on', '2026-11-01');
      el<HTMLFormElement>('dialog.bill-sheet form').requestSubmit();
      await settle();
      expect(store.byId(insurance)).toMatchObject({
        provider: 'Aviva',
        pastProviders: [{ name: 'Admiral', from: null, to: '2026-11-01' }],
      });
      await vi.waitFor(() => expect(el<HTMLDialogElement>('dialog.bill-sheet').open).toBe(false));
      el<HTMLButtonElement>(`#open-bill-${insurance}`).click();
      await settle();
      expect(all('#bill-providers-heading + ul li')).toEqual([
        'Admiral to 1 Nov 2026',
        'Aviva since 1 Nov 2026',
      ]);
    });
  });
});
