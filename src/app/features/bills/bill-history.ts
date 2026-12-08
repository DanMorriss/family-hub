import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Bill } from '../../core/bill-models';
import { dueDatesBetween } from '../../core/bill-schedule';
import { BillStore } from '../../core/bill-store';
import { Occurrence } from '../../core/bill-summary';
import { addDays, addMonths } from '../../core/date-utils';
import { parsePounds, poundsForInput } from '../../core/money';
import { PoundsPipe } from './pounds.pipe';

/** How many past and coming payments the sheet shows. */
const PAST = 3;
const COMING = 2;

/** A bill's prices over time, and its recent and coming payments to tick off or record. */
@Component({
  selector: 'app-bill-history',
  imports: [DatePipe, PoundsPipe],
  template: `
    @let b = bill();
    <section class="sheet-group" aria-labelledby="bill-payments-heading">
      <h3 id="bill-payments-heading">Payments</h3>
      <ul class="payments">
        @for (o of occurrences(); track o.due) {
          <li>
            <span class="payment-date">{{ o.due | date: 'd MMM y' }}</span>
            @if (b.varies && o.due <= today) {
              <label class="visually-hidden" [for]="'paid-amount-' + o.due">
                Amount paid on {{ o.due | date: 'd MMMM' }} (£)
              </label>
              <input
                class="money"
                inputmode="decimal"
                autocomplete="off"
                [id]="'paid-amount-' + o.due"
                [value]="amountText(o)"
                [attr.aria-invalid]="badAmount() === o.due"
                [attr.aria-describedby]="badAmount() === o.due ? 'paid-amount-error' : null"
                (change)="setAmount(o, $event)"
              />
            } @else {
              <span class="payment-amount">{{ o.amount | pounds }}</span>
            }
            @if (o.auto) {
              <span class="muted">{{ o.paid ? 'Taken' : 'To be taken' }}</span>
            } @else {
              <label class="paid-check">
                <input
                  type="checkbox"
                  [id]="'paid-' + o.due"
                  [checked]="o.paid"
                  (change)="store.setPaid(b, o.due, !o.paid)"
                />
                Paid<span class="visually-hidden">: {{ o.due | date: 'd MMMM' }}</span>
              </label>
              @if (o.todoId) {
                <span class="muted">On the todo list</span>
              } @else if (!o.paid) {
                <button type="button" class="link-button" (click)="addTodo(o)">
                  Add as a todo<span class="visually-hidden">: {{ o.due | date: 'd MMMM' }}</span>
                </button>
              }
            }
          </li>
        }
      </ul>
      @if (badAmount()) {
        <p id="paid-amount-error" class="error" role="alert">
          Enter an amount in pounds, like 84.50.
        </p>
      }
    </section>

    @if (b.pastProviders?.length) {
      <section class="sheet-group" aria-labelledby="bill-providers-heading">
        <h3 id="bill-providers-heading">Providers</h3>
        <ul class="prices">
          @for (p of b.pastProviders; track $index) {
            <li>
              <span class="payment-amount">{{ p.name }}</span>
              <span class="muted">
                &ngsp;
                @if (p.from) {
                  {{ p.from | date: 'd MMM y' }}
                }
                to {{ p.to | date: 'd MMM y' }}
              </span>
            </li>
          }
          <li>
            <span class="payment-amount">{{ b.provider }}</span>
            <span class="muted">&ngsp;since {{ b.providerSince | date: 'd MMM y' }}</span>
          </li>
        </ul>
      </section>
    }

    <section class="sheet-group" aria-labelledby="bill-prices-heading">
      <h3 id="bill-prices-heading">Price history</h3>
      <ul class="prices">
        @for (p of prices(); track $index) {
          <li>
            <span>{{ p.from ? (p.from | date: 'd MMM y') : 'At first' }}</span>
            <span class="payment-amount">{{ p.amount | pounds }}</span>
            @if (p.change !== null) {
              <span [class]="p.change > 0 ? 'rise' : 'muted'">
                {{ p.change | pounds: 'change' }} ({{ p.percent }}%)
              </span>
            }
          </li>
        }
      </ul>
    </section>
    <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
  `,
  styleUrl: './bill-history.css',
})
export class BillHistory {
  readonly bill = input.required<Bill>();
  protected readonly store = inject(BillStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly today = this.store.today;
  protected readonly spoken = signal('');
  /** The payment whose amount couldn't be read, by its due day. */
  protected readonly badAmount = signal<string | null>(null);

  protected readonly occurrences = computed<Occurrence[]>(() => {
    const bill = this.bill();
    // Two years either way, so a bill every 24 months has one
    const past = dueDatesBetween(bill, addMonths(this.today, -25), this.today).slice(-PAST);
    const coming = dueDatesBetween(bill, addDays(this.today, 1), addMonths(this.today, 25));
    return [...coming.slice(0, COMING).reverse(), ...past.reverse()].map((due) =>
      this.store.occurrence(bill, due),
    );
  });

  /** Each price, with how much it changed from the one before. */
  protected readonly prices = computed(() =>
    this.bill()
      .prices.map((p, i, all) => {
        const before = i ? all[i - 1].amount : null;
        const change = before === null ? null : p.amount - before;
        const percent = change !== null && before ? Math.round((change / before) * 100) : 0;
        return { ...p, change, percent: percent > 0 ? `+${percent}` : `${percent}` };
      })
      .reverse(),
  );

  protected amountText(o: Occurrence): string {
    return poundsForInput(o.amount);
  }

  protected setAmount(o: Occurrence, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    const amount = text.trim() ? parsePounds(text) : null;
    if (text.trim() && amount === null) {
      this.badAmount.set(o.due);
      return;
    }
    this.badAmount.set(null);
    this.store.setAmount(this.bill(), o.due, amount);
  }

  /** The button goes once there's a todo, so focus moves to the payment's Paid box. */
  protected addTodo(o: Occurrence): void {
    this.store.addTodo(o);
    this.spoken.set('Added to the todo list.');
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`#paid-${CSS.escape(o.due)}`)?.focus(),
      { injector: this.injector },
    );
  }
}
