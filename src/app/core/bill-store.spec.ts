import { TestBed } from '@angular/core/testing';
import { testBill } from '../testing/bills';
import { addDays, parseIsoDate } from './date-utils';
import { BillStore } from './bill-store';
import { TodoStore } from './todo-store';

describe('BillStore', () => {
  let store: BillStore;
  let todos: TodoStore;

  beforeEach(() => {
    store = TestBed.inject(BillStore);
    todos = TestBed.inject(TodoStore);
  });

  const {
    id: _id,
    createdAt: _c,
    updatedAt: _u,
    ...draft
  } = testBill({
    name: 'Window cleaner',
    method: 'manual',
    due: '2026-12-01',
  });

  it('counts a direct debit paid once it is due, and one paid by hand once ticked', () => {
    const auto = store.add({ ...draft, method: 'direct-debit' });
    expect(store.occurrence(auto, store.today).paid).toBe(true);

    const manual = store.add(draft);
    const due = store.today;
    expect(store.occurrence(manual, due)).toMatchObject({ paid: false, needsPaying: true });
    store.setPaid(manual, due, true);
    expect(store.occurrence(manual, due)).toMatchObject({ paid: true, needsPaying: false });
  });

  it('keeps a payment and its todo in step, whichever is ticked', () => {
    const bill = store.add(draft);
    const due = store.today;
    const todoId = store.addTodo(store.occurrence(bill, due));
    const todo = todos.byId(todoId)!;
    expect(todo.title).toMatch(/^Pay Window cleaner £50\.00 by /);
    expect(store.occurrence(bill, due).todoId).toBe(todoId);

    todos.setDone(todoId, true);
    expect(store.occurrence(bill, due).paid).toBe(true);
    // Deleting the done todo leaves it paid
    todos.removeDone();
    expect(store.occurrence(bill, due).paid).toBe(true);

    const second = store.add(draft);
    const secondTodo = store.addTodo(store.occurrence(second, due));
    store.setPaid(second, due, true);
    expect(todos.byId(secondTodo)?.done).toBe(true);
    store.setPaid(second, due, false);
    expect(todos.byId(secondTodo)?.done).toBe(false);
  });

  it('marks a payment paid whose todo was ticked off on a device without bills', () => {
    const bill = store.add(draft);
    const due = store.today;
    const todoId = store.addTodo(store.occurrence(bill, due));
    // As a child's device syncs it: the todo done, the payment untouched
    const todo = todos.byId(todoId)!;
    todos.restore({ ...todo, done: true, completedAt: Date.now() });
    expect(store.paymentsOf(bill.id)[0].paidOn).toBeNull();
    store.settleTodos();
    expect(store.paymentsOf(bill.id)[0].paidOn).toBe(store.today);
    todos.removeDone();
    expect(store.occurrence(bill, due).paid).toBe(true);
  });

  it('renews on a quote, and can be put back as it was', () => {
    const bill = store.add({
      ...draft,
      frequency: 'yearly',
      contractEnd: '2027-01-02',
      prices: [{ from: null, amount: 54000 }],
    });
    store.setQuote(bill, { amount: 65200, renewsOn: '2027-01-02' });
    const was = store.acceptQuote(store.byId(bill.id)!);
    expect(store.byId(bill.id)).toMatchObject({
      prices: [
        { from: null, amount: 54000 },
        { from: '2027-01-02', amount: 65200 },
      ],
      contractEnd: '2028-01-02',
      quote: null,
    });
    const accepted = store.byId(bill.id)!;
    store.update(bill.id, { ...accepted, notes: 'Changed since' });
    store.undoAccept(was);
    expect(store.byId(bill.id)).toMatchObject({
      prices: [{ from: null, amount: 54000 }],
      contractEnd: '2027-01-02',
      quote: { amount: 65200 },
      notes: 'Changed since',
    });
  });

  const day = (iso: string) =>
    new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(parseIsoDate(iso));

  it('adds one todo to shop around before a renewal, saying when to give notice', () => {
    const renews = addDays(store.today, 40);
    const bill = store.add({ ...draft, contractEnd: renews, noticeDays: 30 });
    expect(store.shopTodo(bill, renews)).toBeNull();
    const id = store.addShopTodo(bill, renews);
    expect(store.shopTodo(bill, renews)).toBe(id);
    expect(todos.byId(id)).toMatchObject({
      title: `Shop around for Window cleaner before ${day(addDays(renews, -30))}`,
      body: `Renews on ${day(renews)}. To leave, give notice by ${day(addDays(renews, -30))}.`,
    });
  });

  it('leaves a notice deadline that has passed out of the shop-around todo', () => {
    const renews = addDays(store.today, 10);
    const bill = store.add({ ...draft, contractEnd: renews, noticeDays: 30 });
    const id = store.addShopTodo(bill, renews);
    expect(todos.byId(id)).toMatchObject({
      title: `Shop around for Window cleaner before ${day(renews)}`,
      body: `Renews on ${day(renews)}.`,
    });
  });

  it('records what a bill that varies actually cost', () => {
    const bill = store.add({ ...draft, varies: true });
    store.setAmount(bill, '2026-11-01', 6230);
    expect(store.occurrence(bill, '2026-11-01').amount).toBe(6230);
    expect(store.occurrence(bill, '2026-10-01').amount).toBe(5000);
  });

  it('deletes a bill with its payments, and Undo puts both back', () => {
    const bill = store.add(draft);
    store.setPaid(bill, '2026-11-01', true);
    const removed = store.remove(bill.id)!;
    expect(store.bills()).toEqual([]);
    expect(store.paymentsOf(bill.id)).toEqual([]);
    store.restore(removed);
    expect(store.bills().map((b) => b.name)).toEqual(['Window cleaner']);
    expect(store.paymentsOf(bill.id).map((p) => p.due)).toEqual(['2026-11-01']);
  });

  it('renames a category on every bill in it, including those with none', () => {
    store.add({ ...draft, category: 'Home' });
    store.add({ ...draft, category: '' });
    store.renameCategory('Home', 'House');
    store.renameCategory('Other', 'Odds and ends');
    expect(store.categoriesInUse()).toEqual(['House', 'Odds and ends']);
  });

  it('keeps the payday', () => {
    expect(store.payday()).toEqual({ kind: 'last-working-day' });
    store.setPayday({ kind: 'day', day: 15 });
    expect(store.payday()).toEqual({ kind: 'day', day: 15 });
  });
});
