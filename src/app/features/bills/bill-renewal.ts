import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormField, form, pattern, required, submit } from '@angular/forms/signals';
import { Bill } from '../../core/bill-models';
import { quoteChange, renewalDate } from '../../core/bill-schedule';
import { BillStore } from '../../core/bill-store';
import { parseIsoDate } from '../../core/date-utils';
import { POUNDS_PATTERN, formatChangeOf, parsePounds } from '../../core/money';
import { PoundsPipe } from './pounds.pipe';

const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

/**
 * When a bill renews: its quote against what it costs now, to accept or drop, or a quote to add;
 * and a todo to shop around. Inside the bill's form, so the quote's fields are a group of their
 * own rather than a form, and Enter adds the quote rather than saving the bill.
 */
@Component({
  selector: 'app-bill-renewal',
  imports: [DatePipe, FormField, PoundsPipe],
  template: `
    @let b = bill();
    <section class="sheet-group renewal" aria-labelledby="renewal-heading">
      <h3 id="renewal-heading" tabindex="-1">Renews {{ renews() | date: 'EEE d MMM y' }}</h3>
      @if (accepted()) {
        <p class="accepted">
          Quote accepted.
          <button type="button" class="link-button" id="undo-accept" (click)="undoAccept()">
            Undo
          </button>
        </p>
      }
      @if (b.quote; as quote) {
        <p class="quote">
          Quote: <strong>{{ quote.amount | pounds }}</strong> from
          {{ quote.renewsOn | date: 'd MMM' }}
          @if (change(); as c) {
            <span [class]="c.rises ? 'rise' : 'muted'"
              >{{ c.change }} on {{ c.before | pounds }} now</span
            >
          }
        </p>
        <div class="actions">
          <button type="button" class="button" (click)="drop()">Remove quote</button>
          <button type="button" class="button primary" id="accept-quote" (click)="accept()">
            Accept quote
          </button>
        </div>
      } @else {
        @let amountInvalid = q.amount().invalid() && q.amount().touched();
        @let fromInvalid = q.renewsOn().invalid() && q.renewsOn().touched();
        <div class="form-row">
          <div class="field">
            <label for="quote-amount">Renewal quote (£)</label>
            <input
              id="quote-amount"
              class="money"
              inputmode="decimal"
              autocomplete="off"
              [formField]="q.amount"
              [attr.aria-invalid]="amountInvalid"
              [attr.aria-describedby]="amountInvalid ? 'quote-amount-error' : null"
              (keydown.enter)="add($event)"
            />
          </div>
          <div class="field">
            <label for="quote-from">From</label>
            <input
              id="quote-from"
              type="date"
              [formField]="q.renewsOn"
              [attr.aria-invalid]="fromInvalid"
              [attr.aria-describedby]="fromInvalid ? 'quote-from-error' : null"
              (keydown.enter)="add($event)"
            />
          </div>
          <div class="field">
            <button type="button" class="button" (click)="add($event)">Add quote</button>
          </div>
          @if (amountInvalid) {
            <p id="quote-amount-error" class="error">{{ q.amount().errors()[0].message }}</p>
          }
          @if (fromInvalid) {
            <p id="quote-from-error" class="error">{{ q.renewsOn().errors()[0].message }}</p>
          }
        </div>
      }
      @if (shopTodo()) {
        <p class="muted">Shopping around is on the todo list.</p>
      } @else {
        <button type="button" class="link-button" (click)="shopAround()">
          Add a shop-around todo
        </button>
      }
    </section>
    <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
  `,
  styleUrl: './bill-renewal.css',
})
export class BillRenewal {
  readonly bill = input.required<Bill>();
  /** Accepting a quote, or undoing that, changed the bill: as it is now. */
  readonly renewed = output<Bill>();
  private readonly store = inject(BillStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly spoken = signal('');

  /** Only shown for a bill that renews (core/bill-schedule.ts renewalDate). */
  protected readonly renews = computed(() => renewalDate(this.bill(), this.store.today) ?? '');
  protected readonly change = computed(() => {
    const c = quoteChange(this.bill());
    return (
      c && { before: c.before, change: formatChangeOf(c.change, c.before), rises: c.change > 0 }
    );
  });
  protected readonly shopTodo = computed(() => this.store.shopTodo(this.bill(), this.renews()));

  /** The bill as it was before its quote was accepted here, for Undo; gone with another bill. */
  protected readonly accepted = linkedSignal<string, Bill | null>({
    // A computed, so a change to the same bill doesn't count as another bill
    source: computed(() => this.bill().id),
    computation: () => null,
  });

  /** Empty for each renewal, but not cleared by other changes to the bill, such as a sync. */
  private readonly model = linkedSignal({
    source: this.renews,
    computation: (renewsOn: string) => ({ amount: '', renewsOn }),
  });
  protected readonly q = form(this.model, (p) => {
    required(p.amount, { message: 'Enter the quote, like 652.00.' });
    pattern(p.amount, POUNDS_PATTERN, { message: 'Enter the quote in pounds, like 652.00.' });
    required(p.renewsOn, { message: 'Enter the day the new price starts.' });
  });

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const added = await submit(this.q, async () => {
      const { amount, renewsOn } = this.model();
      this.store.setQuote(this.bill(), { amount: parsePounds(amount) ?? 0, renewsOn });
      return undefined;
    });
    if (added) this.say('Quote added.', '#accept-quote');
    else this.focus('[aria-invalid="true"]');
  }

  /** Renews on it, with Undo, which takes focus as the button goes. */
  protected accept(): void {
    const quote = this.bill().quote;
    this.accepted.set(this.store.acceptQuote(this.bill()));
    this.emitRenewed();
    const starts = quote ? DAY_MONTH.format(parseIsoDate(quote.renewsOn)) : '';
    this.say(`Quote accepted. The new price starts on ${starts}.`, '#undo-accept');
  }

  protected undoAccept(): void {
    const was = this.accepted();
    if (!was) return;
    this.store.undoAccept(was);
    this.accepted.set(null);
    this.emitRenewed();
    this.say('Quote put back.', '#accept-quote');
  }

  protected drop(): void {
    this.accepted.set(null);
    this.store.setQuote(this.bill(), null);
    this.say('Quote removed.', '#quote-amount');
  }

  protected shopAround(): void {
    this.store.addShopTodo(this.bill(), this.renews());
    this.say('Added to the todo list.', '#renewal-heading');
  }

  /** As the store has it now: the input follows only once the sheet renders again. */
  private emitRenewed(): void {
    const bill = this.store.byId(this.bill().id);
    if (bill) this.renewed.emit(bill);
  }

  /** Says what happened, and moves focus on from the button that's gone. */
  private say(message: string, focus: string): void {
    this.spoken.set(message);
    this.focus(focus);
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
