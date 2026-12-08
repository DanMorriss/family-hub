import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Suggestion, senderKey, sentOn, suggestionsFor } from '../../core/bill-email';
import { BillEmail } from '../../core/bill-email-models';
import { BillEmailStore } from '../../core/bill-email-store';
import { BillStore } from '../../core/bill-store';
import { shortDate } from '../../core/date-utils';
import { formatPounds } from '../../core/money';
import { Sheet } from '../../shared/sheet';
import { BillFromEmail, draftFromEmail } from './bill-draft';
import { EmailText } from './email-text';
import { EmailView } from './email-view';

const day = (iso: string) => shortDate(iso, true);

/** What a suggestion would change, in words. */
function describe(s: Suggestion): string {
  switch (s.kind) {
    case 'quote':
      return `Renewal quote: ${formatPounds(s.quote.amount)} from ${day(s.quote.renewsOn)}`;
    case 'price':
      return `New price: ${formatPounds(s.amount)} from ${day(s.from)}`;
    case 'payment':
      return `The payment due ${day(s.due)} came to ${formatPounds(s.amount)}`;
    case 'contract-end':
      return `The contract ends ${day(s.date)}`;
  }
}

/**
 * One email from a provider: what Claude read in it, the bill it's filed under, the changes it
 * suggests making to that bill, and the email itself.
 */
@Component({
  selector: 'app-bill-email-sheet',
  imports: [DatePipe, EmailText, Sheet],
  templateUrl: './bill-email-sheet.html',
  styleUrl: './bill-email-sheet.css',
})
export class BillEmailSheet {
  /** The email to show; null to close. */
  readonly emailId = input<string | null>(null);
  readonly closed = output<void>();
  readonly deleted = output<BillEmail>();
  readonly newBill = output<BillFromEmail>();

  protected readonly bills = inject(BillStore);
  private readonly emails = inject(BillEmailStore);
  private readonly view = inject(EmailView);
  private readonly sheet = viewChild.required(Sheet);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly spoken = signal('');

  constructor() {
    // Deleted on another device while open: nothing is left to show
    effect(() => {
      if (this.emailId() && !this.row()) untracked(() => this.close());
    });
  }

  /** The last email shown stays while the sheet moves away. */
  private readonly shownId = linkedSignal<string | null, string | null>({
    source: this.emailId,
    computation: (id, previous) => id ?? previous?.value ?? null,
  });
  protected readonly row = computed(() => {
    const id = this.shownId();
    return id ? (this.view.row(id) ?? null) : null;
  });
  protected readonly sent = computed(() => {
    const row = this.row();
    return row ? sentOn(row.email) : null;
  });
  protected readonly sender = computed(() => senderKey(this.row()?.sender ?? ''));

  protected readonly suggestions = computed(() => {
    const row = this.row();
    if (!row?.bill || !row.reading) return [];
    const bill = row.bill;
    const paid = (due: string) => this.bills.occurrence(bill, due).amount;
    return suggestionsFor(bill, row.reading, this.bills.today, paid).map((s) => ({
      suggestion: s,
      text: describe(s),
    }));
  });

  /** The bill chosen to file it under, until it's filed. */
  protected readonly filing = linkedSignal(() => this.row()?.bill?.id ?? '');

  protected choose(event: Event): void {
    this.filing.set((event.target as HTMLSelectElement).value);
  }

  /** Every email from its sender goes under the chosen bill, or none. */
  protected file(): void {
    const row = this.row();
    if (!row) return;
    const bill = this.bills.byId(this.filing());
    if (bill) this.bills.addSender(bill, this.sender());
    else if (row.bill && row.filedBy) this.bills.removeSender(row.bill, row.filedBy);
    const now = this.row()?.bill;
    this.say(
      now
        ? `Filed under ${now.name}, with emails from ${this.sender()}.`
        : 'Not filed under a bill.',
      '#email-bill',
    );
  }

  protected setUpBill(): void {
    const row = this.row();
    if (!row) return;
    const draft = draftFromEmail(row.email, row.reading, this.bills.today);
    this.close();
    this.newBill.emit({ draft, sender: this.sender() });
  }

  /** The change is made, so its button goes: focus moves to the next, or the heading. */
  protected apply(s: Suggestion, index: number, text: string): void {
    const bill = this.row()?.bill;
    if (!bill) return;
    if (s.kind === 'quote') this.bills.setQuote(bill, s.quote);
    if (s.kind === 'price') this.bills.setPrice(bill, s.amount, s.from);
    if (s.kind === 'payment') this.bills.setAmount(bill, s.due, s.amount);
    if (s.kind === 'contract-end') this.bills.setContractEnd(bill, s.date);
    this.spoken.set(`Done: ${text}.`);
    this.afterRender(() => {
      const buttons = this.host.querySelectorAll<HTMLElement>('.suggestions button');
      (buttons[Math.min(index, buttons.length - 1)] ?? this.heading())?.focus();
    });
  }

  protected done(): void {
    const row = this.row();
    if (row) this.emails.setHandled(row.email, true);
    this.close();
  }

  protected remove(): void {
    const row = this.row();
    this.close();
    if (row) this.deleted.emit(row.email);
  }

  protected close(): void {
    this.sheet().dismiss();
  }

  private heading(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('#email-subject');
  }

  private say(message: string, focus: string): void {
    this.spoken.set(message);
    this.afterRender(() => this.host.querySelector<HTMLElement>(focus)?.focus());
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
