import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormField, form, maxLength, required, submit } from '@angular/forms/signals';
import { BILL_NAME_MAX, Bill } from '../../core/bill-models';
import { BillStore } from '../../core/bill-store';
import { attentionItems, billCategories, billTotals } from '../../core/bill-summary';
import { Family } from '../../core/family';
import { focusPageHeading } from '../../shared/focus-heading';
import { Sheet } from '../../shared/sheet';
import { UndoService, focusUndo } from '../../shared/undo';
import { AccountService } from '../../sync/account.service';
import { BillAttention } from './bill-attention';
import { BillOverview } from './bill-overview';
import { BillPayday } from './bill-payday';
import { BillRow } from './bill-row';
import { BillSheet, BillSheetTarget } from './bill-sheet';
import { PoundsPipe } from './pounds.pipe';

/**
 * The household's bills, subscriptions and renewals: what needs doing soon, what it all costs,
 * and each bill in its category. Only adults see them.
 */
@Component({
  selector: 'app-bills',
  imports: [
    BillAttention,
    BillOverview,
    BillPayday,
    BillRow,
    BillSheet,
    FormField,
    PoundsPipe,
    Sheet,
  ],
  templateUrl: './bills.html',
  styleUrl: './bills.css',
})
export class Bills {
  protected readonly store = inject(BillStore);
  protected readonly account = inject(AccountService);
  private readonly family = inject(Family);
  private readonly undo = inject(UndoService);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly totals = computed(() => billTotals(this.store.bills(), this.store.today));
  protected readonly categories = computed(() =>
    billCategories(this.store.bills(), this.store.today),
  );
  protected readonly attention = computed(() =>
    attentionItems(
      this.store.bills(),
      (bill, due) => this.store.occurrence(bill, due),
      this.store.today,
    ),
  );
  /** For each bill's row: whether it needs paying, and when it renews, if soon. */
  protected readonly flags = computed(() => {
    const needsPaying = new Set<string>();
    const renews = new Map<string, string>();
    for (const item of this.attention()) {
      if (item.kind === 'pay') needsPaying.add(item.bill.id);
      if (item.kind === 'renewal') renews.set(item.bill.id, item.date);
    }
    return { needsPaying, renews };
  });

  protected readonly sheetTarget = signal<BillSheetTarget>(null);
  /** The category being renamed. */
  protected readonly renaming = signal<string | null>(null);
  /** Starts as the category's name each time the dialog opens. */
  private readonly renameModel = linkedSignal(() => ({ name: this.renaming() ?? '' }));
  protected readonly renameForm = form(this.renameModel, (p) => {
    required(p.name, { message: 'Give the category a name.' });
    maxLength(p.name, BILL_NAME_MAX);
  });
  protected readonly spoken = signal('');

  protected person(bill: Bill): string | undefined {
    return this.family.name(bill.personId);
  }

  protected openNew(category = ''): void {
    this.sheetTarget.set({ newIn: category });
  }

  protected added(bill: Bill): void {
    this.announce(`Added ${bill.name}.`);
  }

  protected deleted(bill: Bill): void {
    const removed = this.store.remove(bill.id);
    if (!removed) return;
    this.undo.show(
      { message: `Deleted ${bill.name}.`, undo: () => this.store.restore(removed) },
      false,
    );
    this.afterRender(() => focusUndo(this.doc) || focusPageHeading(this.doc));
  }

  /** Focus goes back to the bill, unless something else (Undo) has it already. */
  protected sheetClosed(): void {
    const target = this.sheetTarget();
    this.sheetTarget.set(null);
    this.afterRender(() => {
      const active = this.doc.activeElement;
      if (active && active !== this.doc.body) return;
      const own = target && 'id' in target && this.doc.getElementById(`open-bill-${target.id}`);
      if (own) own.focus();
      else focusPageHeading(this.doc);
    });
  }

  /** Focus stays on the category's Rename button, wherever the new name puts it. */
  protected async rename(event: Event, from: string): Promise<void> {
    event.preventDefault();
    const to = this.renameModel().name.trim();
    // Closed after submit(), or the form stays submitting (CLAUDE.md)
    const saved = await submit(this.renameForm, async () => {
      this.store.renameCategory(from, to);
      return undefined;
    });
    if (!saved) {
      this.afterRender(() => this.doc.getElementById('category-name')?.focus());
      return;
    }
    this.renaming.set(null);
    if (to !== from) this.announce(`Renamed ${from} to ${to}.`);
    this.afterRender(() => {
      const index = this.categories().findIndex((c) => c.name === to);
      this.doc.getElementById(`rename-${index}`)?.focus();
    });
  }

  private announce(message: string): void {
    this.spoken.set('');
    this.afterRender(() => this.spoken.set(message));
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
