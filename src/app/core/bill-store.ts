import { Service, computed, inject } from '@angular/core';
import { Bill, BillPayment, BillQuote, DEFAULT_PAYDAY, Payday, paymentId } from './bill-models';
import { nextTermEnd, noticeDeadline, priceOn, withPrice } from './bill-schedule';
import { Occurrence, PAY_SOON_DAYS, categoryOf } from './bill-summary';
import { addDays, parseIsoDate, toIsoDate } from './date-utils';
import { LocalRecords } from './local-records';
import { formatPounds } from './money';
import { TodoStore } from './todo-store';

/** What someone writes or chooses for a bill; the store keeps the rest. */
export type BillDraft = Omit<Bill, 'id' | 'createdAt' | 'updatedAt'>;

/** A bill just deleted, with its payments, to put back. */
export interface RemovedBill {
  bill: Bill;
  payments: BillPayment[];
}

const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const distinct = (values: string[]) =>
  [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/**
 * The household's bills, the payments made on them, and its payday. Only adults' devices
 * have these (core/synced-collection.ts ADULT_KINDS).
 */
@Service()
export class BillStore {
  private readonly local = inject(LocalRecords);
  private readonly records = this.local.collection<Bill>('bill');
  private readonly payments = this.local.collection<BillPayment>('bill-payment');
  private readonly settings = this.local.collection<Payday>('bill-setting');
  private readonly todos = inject(TodoStore);

  readonly today = toIsoDate(new Date());

  readonly bills = computed(() =>
    [...this.records.items()].sort((a, b) => a.name.localeCompare(b.name)),
  );
  /** Every category in use, A to Z. */
  readonly categoriesInUse = computed(() => distinct(this.bills().map((b) => b.category)));
  /** Every account or card bills are paid from, A to Z. */
  readonly accountsInUse = computed(() => distinct(this.bills().map((b) => b.paidFrom)));
  readonly payday = computed(() => this.settings.get('payday') ?? DEFAULT_PAYDAY);

  byId(id: string): Bill | undefined {
    return this.records.get(id);
  }

  add(draft: BillDraft): Bill {
    const now = this.local.now();
    const bill: Bill = { ...draft, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    this.records.put(bill.id, bill);
    return bill;
  }

  /** Deleted meanwhile (on another phone), `original` brings it back with the changes. */
  update(id: string, draft: BillDraft, original?: Bill): void {
    const bill = this.records.get(id) ?? original;
    if (!bill) return;
    this.records.put(id, { ...bill, ...draft, updatedAt: this.local.now() });
  }

  remove(id: string): RemovedBill | undefined {
    const bill = this.records.get(id);
    if (!bill) return undefined;
    const payments = this.paymentsOf(id);
    this.records.remove(id);
    this.payments.apply(payments.map((p) => ({ id: paymentId(p.billId, p.due), data: null })));
    return { bill, payments };
  }

  restore({ bill, payments }: RemovedBill): void {
    this.records.put(bill.id, bill);
    this.payments.apply(payments.map((p) => ({ id: paymentId(p.billId, p.due), data: p })));
  }

  /** Moves every bill in a category (as billCategories() names it) to another name. */
  renameCategory(from: string, to: string): void {
    const name = to.trim();
    if (!name || name === from) return;
    const now = this.local.now();
    this.records.apply(
      this.bills()
        .filter((b) => categoryOf(b) === from)
        .map((b) => ({ id: b.id, data: { ...b, category: name, updatedAt: now } })),
    );
  }

  /**
   * Undoes accepting a quote: its prices, contract end and quote as they were, keeping any other
   * change since.
   */
  undoAccept(was: Bill): void {
    const bill = this.byId(was.id);
    if (!bill) return;
    const { prices, contractEnd, quote } = was;
    this.change(bill, { prices, contractEnd, quote });
  }

  /** Records the quote for its renewal, or drops it with null. */
  setQuote(bill: Bill, quote: BillQuote | null): void {
    this.change(bill, { quote });
  }

  /** A new price from a day on, as changing its amount in the sheet makes. */
  setPrice(bill: Bill, amount: number, from: string): void {
    this.change(bill, { prices: withPrice(bill, amount, from) });
  }

  setContractEnd(bill: Bill, contractEnd: string): void {
    this.change(bill, { contractEnd });
  }

  /** Emails from this sender (core/bill-email.ts senderKey) are this bill's, and no other's. */
  addSender(bill: Bill, sender: string): void {
    for (const other of this.bills()) {
      if (other.id !== bill.id && other.senders?.includes(sender)) this.removeSender(other, sender);
    }
    const current = this.byId(bill.id) ?? bill;
    if (!current.senders?.includes(sender)) {
      this.change(current, { senders: [...(current.senders ?? []), sender] });
    }
  }

  removeSender(bill: Bill, sender: string): void {
    this.change(bill, { senders: (bill.senders ?? []).filter((s) => s !== sender) });
  }

  private change(bill: Bill, changes: Partial<Bill>): void {
    this.records.put(bill.id, { ...bill, ...changes, updatedAt: this.local.now() });
  }

  /**
   * Renews on the quote: its price from the renewal, and the contract (if it has an end) runs
   * another term. Gives the bill as it was, for Undo.
   */
  acceptQuote(bill: Bill): Bill {
    const { quote } = bill;
    if (!quote) return bill;
    this.change(bill, {
      prices: withPrice(bill, quote.amount, quote.renewsOn),
      contractEnd: nextTermEnd(bill),
      quote: null,
    });
    return bill;
  }

  /** The todo to shop around before a renewal, if there is one. */
  shopTodo(bill: Bill, renewsOn: string): string | null {
    const key = `${bill.id}|${renewsOn}`;
    return this.todos.todos().find((t) => t.billRenewal === key)?.id ?? null;
  }

  /** A todo to shop around before it renews, saying when notice must be given by, if it's ahead. */
  addShopTodo(bill: Bill, renewsOn: string): string {
    const deadline = noticeDeadline(bill);
    const notice = deadline && deadline >= this.today && deadline < renewsOn ? deadline : null;
    const day = (iso: string) => DAY_MONTH.format(parseIsoDate(iso));
    const todo = this.todos.add({
      title: `Shop around for ${bill.name} before ${day(notice ?? renewsOn)}`,
      body:
        `Renews on ${day(renewsOn)}.` + (notice ? ` To leave, give notice by ${day(notice)}.` : ''),
      notes: '',
      links: [],
      categoryId: null,
      assigneeId: bill.personId,
      important: false,
      billRenewal: `${bill.id}|${renewsOn}`,
    });
    return todo.id;
  }

  setPayday(payday: Payday): void {
    this.settings.put('payday', payday);
  }

  /** The payments recorded for a bill, latest first. */
  paymentsOf(billId: string): BillPayment[] {
    return this.payments
      .items()
      .filter((p) => p.billId === billId)
      .sort((a, b) => b.due.localeCompare(a.due));
  }

  /**
   * One time it's due. Taken automatically, it's paid once the day comes; paid by hand, once
   * someone ticks it off, or its todo.
   */
  occurrence(bill: Bill, due: string): Occurrence {
    const payment = this.payments.get(paymentId(bill.id, due));
    const todoId = payment?.todoId ?? null;
    const auto = bill.method !== 'manual';
    const todoDone = todoId ? this.todos.byId(todoId)?.done === true : false;
    const paid = auto ? due <= this.today : payment?.paidOn != null || todoDone;
    return {
      bill,
      due,
      amount: payment?.amount ?? priceOn(bill, due),
      auto,
      paid,
      needsPaying: !auto && !paid && due <= addDays(this.today, PAY_SOON_DAYS),
      todoId: todoId && this.todos.byId(todoId) ? todoId : null,
    };
  }

  /** Ticks a payment off, or back on, and its todo with it. */
  setPaid(bill: Bill, due: string, paid: boolean): void {
    const payment = this.paymentFor(bill, due);
    this.payments.put(paymentId(bill.id, due), {
      ...payment,
      paidOn: paid ? this.today : null,
    });
    if (payment.todoId) this.todos.setDone(payment.todoId, paid);
  }

  /**
   * Marks paid each payment whose todo was ticked off where the payment couldn't be (a child's
   * device), so it stays paid once that todo is deleted. Sync calls it after each round.
   */
  settleTodos(): void {
    this.payments.apply(
      this.payments.entries().flatMap(([id, payment]) => {
        const todo = payment.todoId ? this.todos.byId(payment.todoId) : undefined;
        if (payment.paidOn !== null || !todo?.done) return [];
        const paidOn = toIsoDate(new Date(todo.completedAt ?? this.local.now()));
        return [{ id, data: { ...payment, paidOn } }];
      }),
    );
  }

  /** What was actually paid, for a bill whose amount varies; null for its usual price. */
  setAmount(bill: Bill, due: string, amount: number | null): void {
    this.payments.put(paymentId(bill.id, due), { ...this.paymentFor(bill, due), amount });
  }

  /** A todo to pay it, linked to the payment, for the bill's person. */
  addTodo(occurrence: Occurrence): string {
    const { bill, due, amount } = occurrence;
    const id = paymentId(bill.id, due);
    const todo = this.todos.add({
      title: `Pay ${bill.name} ${formatPounds(amount)} by ${DAY_MONTH.format(parseIsoDate(due))}`,
      // Not the account number: everyone in the household sees todos, children too
      body: bill.provider ? `To ${bill.provider}` : '',
      notes: '',
      links: bill.accountUrl ? [{ url: bill.accountUrl, label: bill.provider }] : [],
      categoryId: null,
      assigneeId: bill.personId,
      important: false,
      billPaymentId: id,
    });
    this.payments.put(id, { ...this.paymentFor(bill, due), todoId: todo.id });
    return todo.id;
  }

  private paymentFor(bill: Bill, due: string): BillPayment {
    return (
      this.payments.get(paymentId(bill.id, due)) ?? {
        billId: bill.id,
        due,
        amount: null,
        paidOn: null,
        todoId: null,
      }
    );
  }
}
