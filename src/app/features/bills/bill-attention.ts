import { DatePipe } from '@angular/common';
import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Bill } from '../../core/bill-models';
import { quoteChange } from '../../core/bill-schedule';
import { BillStore } from '../../core/bill-store';
import { AttentionItem } from '../../core/bill-summary';
import { formatChangeOf } from '../../core/money';
import { UndoService, focusUndo } from '../../shared/undo';
import { PoundsPipe } from './pounds.pipe';

const itemKey = (item: AttentionItem) => `${item.kind}-${item.bill.id}-${item.date}`;

/** What needs doing soon: bills to pay by hand, renewals, and notice to give. */
@Component({
  selector: 'app-bill-attention',
  imports: [DatePipe, PoundsPipe],
  template: `
    <section class="panel attention" aria-labelledby="attention-heading">
      <h2 id="attention-heading" tabindex="-1">Needs attention</h2>
      <ul>
        @for (row of rows(); track row.key) {
          @let item = row.item;
          <li [id]="row.key">
            <div class="what">
              <button type="button" class="link-button bill-link" (click)="opened.emit(item.bill)">
                {{ item.bill.name }}
              </button>
              @switch (item.kind) {
                @case ('pay') {
                  <span [class]="item.overdue ? 'when late' : 'when'">
                    {{ item.occurrence.amount | pounds }}
                    {{ item.overdue ? 'was due' : 'due' }} {{ item.date | date: 'EEE d MMM' }}
                  </span>
                }
                @case ('renewal') {
                  <span class="when">Renews {{ item.date | date: 'EEE d MMM' }}</span>
                  @if (row.quote; as quote) {
                    <span [class]="quote.rises ? 'rise' : 'when'">Quote {{ quote.change }}</span>
                  }
                }
                @case ('notice') {
                  <span class="when">
                    Last day to give notice: {{ item.date | date: 'EEE d MMM' }}
                  </span>
                }
              }
            </div>
            @if (item.kind === 'pay') {
              <div class="actions">
                @if (item.occurrence.todoId) {
                  <span class="muted">On the todo list</span>
                } @else {
                  <button type="button" class="button" (click)="addTodo(item)">
                    Add as a todo<span class="visually-hidden">: {{ item.bill.name }}</span>
                  </button>
                }
                <button type="button" class="button primary" (click)="paid(item)">
                  Mark paid<span class="visually-hidden">: {{ item.bill.name }}</span>
                </button>
              </div>
            } @else {
              <div class="actions">
                @if (row.shopping) {
                  <span class="muted">Shopping around is on the todo list</span>
                } @else {
                  <button type="button" class="button shop" (click)="shopAround(item)">
                    Shop around<span class="visually-hidden">: {{ item.bill.name }}</span>
                  </button>
                }
                @if (item.kind === 'renewal' && item.bill.quote) {
                  <button type="button" class="button primary" (click)="accept(item)">
                    Accept quote<span class="visually-hidden">: {{ item.bill.name }}</span>
                  </button>
                }
              </div>
            }
          </li>
        } @empty {
          <li class="muted">
            Nothing to pay by hand, renew or give notice on in the next few weeks.
          </li>
        }
      </ul>
    </section>
    <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
  `,
  styleUrl: './bill-attention.css',
})
export class BillAttention {
  readonly items = input.required<AttentionItem[]>();
  readonly opened = output<Bill>();

  private readonly store = inject(BillStore);
  private readonly undo = inject(UndoService);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly spoken = signal('');
  /** Each item with its quote's change, and whether shopping around is on the todo list. */
  protected readonly rows = computed(() =>
    this.items().map((item) => {
      const change = item.kind === 'renewal' ? quoteChange(item.bill) : null;
      return {
        item,
        key: itemKey(item),
        quote: change && {
          change: formatChangeOf(change.change, change.before),
          rises: change.change > 0,
        },
        shopping: item.kind !== 'pay' && !!this.store.shopTodo(item.bill, item.renewsOn),
      };
    }),
  );

  /** It leaves the list, so focus moves to the next thing to do, or the heading. */
  protected paid(item: AttentionItem & { kind: 'pay' }): void {
    const items = this.items();
    const index = items.indexOf(item);
    const next = items[index + 1] ?? items[index - 1];
    this.store.setPaid(item.bill, item.date, true);
    this.spoken.set(`${item.bill.name} marked paid.`);
    this.afterRender(() => {
      const target =
        next && this.host.querySelector<HTMLElement>(`#${CSS.escape(itemKey(next))} button`);
      (target ?? this.host.querySelector<HTMLElement>('#attention-heading'))?.focus();
    });
  }

  /** The button goes, so focus moves to Mark paid beside it. */
  protected addTodo(item: AttentionItem & { kind: 'pay' }): void {
    this.store.addTodo(item.occurrence);
    this.spoken.set(`Added paying ${item.bill.name} to the todo list.`);
    this.afterRender(() =>
      this.host
        .querySelector<HTMLElement>(`#${CSS.escape(itemKey(item))} .button.primary`)
        ?.focus(),
    );
  }

  /** A todo to shop around; the button goes, so focus moves to the bill's name. */
  protected shopAround(item: AttentionItem & { renewsOn: string }): void {
    this.store.addShopTodo(item.bill, item.renewsOn);
    this.spoken.set(`Added shopping around for ${item.bill.name} to the todo list.`);
    this.afterRender(() =>
      this.host.querySelector<HTMLElement>(`#${CSS.escape(itemKey(item))} .bill-link`)?.focus(),
    );
  }

  /** Renews on the quote, with Undo, which takes focus as the button goes. */
  protected accept(item: AttentionItem): void {
    const was = this.store.acceptQuote(item.bill);
    this.undo.show(
      {
        message: `Accepted the quote for ${item.bill.name}.`,
        undo: () => this.store.undoAccept(was),
      },
      false,
    );
    this.afterRender(() => focusUndo(this.doc));
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
