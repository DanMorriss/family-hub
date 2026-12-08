import { Service, computed, inject } from '@angular/core';
import { BillPayment } from './bill-models';
import { toIsoDate } from './date-utils';
import { LocalRecords } from './local-records';
import { Todo } from './models';
import { byRank, moveTo, nextRank } from './rank';

/** The longest a todo's title can be. */
export const TODO_TITLE_MAX = 200;
/** The longest its body or notes can be: plenty, and well inside a synced record's 64 kB. */
export const TODO_TEXT_MAX = 4000;
export const TODO_LINKS_MAX = 20;

/** What someone writes or chooses for a todo; the store keeps the rest. */
export type TodoDraft = Pick<
  Todo,
  'title' | 'body' | 'notes' | 'links' | 'categoryId' | 'assigneeId' | 'important'
>;

/** The household's todos, one record each, kept in the order people put them in. */
@Service()
export class TodoStore {
  private readonly local = inject(LocalRecords);
  private readonly records = this.local.collection<Todo>('todo');
  /** Bill payments, which a todo made for one ticks off (core/bill-store.ts). */
  private readonly payments = this.local.collection<BillPayment>('bill-payment');

  readonly todos = computed(() => [...this.records.items()].sort(byRank));

  byId(id: string): Todo | undefined {
    return this.records.get(id);
  }

  /** Adds it at the end of its category. */
  add(draft: TodoDraft & Pick<Todo, 'billPaymentId' | 'billRenewal'>): Todo {
    const now = this.local.now();
    const todo: Todo = {
      ...draft,
      id: crypto.randomUUID(),
      done: false,
      rank: this.endOf(draft.categoryId),
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    this.records.put(todo.id, todo);
    return todo;
  }

  /**
   * Saves changes to what it says; moved to another category, it goes at the end of that one.
   * Deleted meanwhile (on another phone), `original` brings it back with the changes, rather
   * than losing them.
   */
  update(id: string, draft: TodoDraft, original?: Todo): void {
    const todo = this.records.get(id) ?? original;
    if (!todo) return;
    const moved = todo.categoryId !== draft.categoryId;
    this.records.put(id, {
      ...todo,
      ...draft,
      rank: moved ? this.endOf(draft.categoryId) : todo.rank,
      updatedAt: this.local.now(),
    });
  }

  setDone(id: string, done: boolean): void {
    const todo = this.records.get(id);
    if (!todo || todo.done === done) return;
    const now = this.local.now();
    this.records.put(id, { ...todo, done, completedAt: done ? now : null, updatedAt: now });
    // Only an adult's device has the payment: anyone else's leaves it to the todo
    const payment = todo.billPaymentId ? this.payments.get(todo.billPaymentId) : undefined;
    if (payment && (payment.paidOn !== null) !== done) {
      this.payments.put(todo.billPaymentId!, {
        ...payment,
        paidOn: done ? toIsoDate(new Date(now)) : null,
      });
    }
  }

  remove(id: string): Todo | undefined {
    const todo = this.records.get(id);
    this.records.remove(id);
    return todo;
  }

  /** Deletes every todo that's been ticked off; returns them, for Undo. */
  removeDone(): Todo[] {
    const done = this.todos().filter((t) => t.done);
    this.records.apply(done.map((t) => ({ id: t.id, data: null })));
    return done;
  }

  /** Puts back todos just deleted, as they were. */
  restore(...todos: Todo[]): void {
    this.records.apply(todos.map((t) => ({ id: t.id, data: t })));
  }

  /** Moves a todo to position `to` among `shown`, the todos around it as they're shown. */
  move(shown: readonly Todo[], id: string, to: number): void {
    this.records.apply(
      moveTo(shown, id, to).flatMap(({ id: changed, rank }) => {
        const todo = this.records.get(changed);
        return todo && todo.rank !== rank ? [{ id: changed, data: { ...todo, rank } }] : [];
      }),
    );
  }

  /** Changes a field on several todos at once, e.g. when their category or person goes. */
  reassign(ids: readonly string[], change: Pick<Partial<Todo>, 'categoryId' | 'assigneeId'>): void {
    this.records.apply(
      ids.flatMap((id) => {
        const todo = this.records.get(id);
        return todo ? [{ id, data: { ...todo, ...change } }] : [];
      }),
    );
  }

  private endOf(categoryId: string | null): number {
    return nextRank(this.todos().filter((t) => t.categoryId === categoryId));
  }
}
