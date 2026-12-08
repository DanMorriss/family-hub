import { TestBed } from '@angular/core/testing';
import { testBill } from '../testing/bills';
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
