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
  viewChild,
} from '@angular/core';
import { FormField, form, submit } from '@angular/forms/signals';
import {
  Bill,
  METHOD_LABELS,
  PAYMENT_METHODS,
  SUGGESTED_BILL_CATEGORIES,
} from '../../core/bill-models';
import { priceOn, renewalDate, scheduleLabel } from '../../core/bill-schedule';
import { BillStore } from '../../core/bill-store';
import { Family } from '../../core/family';
import { parsePounds } from '../../core/money';
import { Sheet } from '../../shared/sheet';
import { BillHistory } from './bill-history';
import { BillRenewal } from './bill-renewal';
import { ChoiceField } from './choice-field';
import { BillEmailList } from './bill-email-list';
import {
  BillFromEmail,
  Draft,
  HOW_OFTEN,
  HOW_OFTEN_LABELS,
  MOST_APART,
  billSchema,
  scheduleOf,
  switchesProvider,
  toBill,
  toDraft,
} from './bill-draft';

/**
 * What the sheet is for: a bill to change, a new one (in a category, or none, perhaps as an
 * email describes it), or nothing.
 */
export type BillSheetTarget = Bill | { newIn: string; fromEmail?: BillFromEmail } | null;

/** Adds a bill, or shows one to change or delete, with its prices and payments. */
@Component({
  selector: 'app-bill-sheet',
  imports: [BillEmailList, BillHistory, BillRenewal, ChoiceField, FormField, Sheet],
  templateUrl: './bill-sheet.html',
  styleUrl: './bill-sheet.css',
})
export class BillSheet {
  readonly target = input<BillSheetTarget>(null);
  readonly closed = output<void>();
  readonly added = output<Bill>();
  readonly deleted = output<Bill>();

  protected readonly store = inject(BillStore);
  protected readonly people = inject(Family).people;
  private readonly sheet = viewChild.required(Sheet);
  private readonly formEl = viewChild.required<ElementRef<HTMLElement>>('formEl');
  private readonly injector = inject(Injector);

  protected readonly howOften = HOW_OFTEN;
  protected readonly howOftenLabels = HOW_OFTEN_LABELS;
  protected readonly mostApart = MOST_APART;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly methodLabels = METHOD_LABELS;
  /** The suggestions and every category in use, for the category field to offer. */
  protected readonly categoryChoices = computed(() => [
    ...new Set([...SUGGESTED_BILL_CATEGORIES, ...this.store.categoriesInUse()]),
  ]);

  /** The last target shown stays while the sheet moves away. */
  private readonly shown = linkedSignal<BillSheetTarget, BillSheetTarget>({
    source: this.target,
    computation: (target, previous) => target ?? previous?.value ?? null,
  });
  /** The bill being changed, as it is now (another phone may change it meanwhile). */
  protected readonly existing = computed(() => {
    const shown = this.shown();
    return shown && 'id' in shown ? (this.store.byId(shown.id) ?? shown) : null;
  });
  /** Starts afresh on each opening; kept as it was while the sheet closes. */
  protected readonly model = linkedSignal<BillSheetTarget, Draft>({
    source: this.target,
    computation: (target, previous) => {
      if (!target) return previous?.value ?? toDraft(null, this.store.today);
      if ('id' in target) return toDraft(target, this.store.today);
      return {
        ...toDraft(null, this.store.today),
        category: target.newIn,
        ...target.fromEmail?.draft,
      };
    },
  });
  protected readonly f = form(this.model, billSchema);

  /** Weeks or months, when it's every few. */
  protected readonly apart = computed(() => {
    const often = this.model().frequency;
    return often === 'weeks' || often === 'months' ? often : null;
  });

  /** Which day of the month it falls on, for a bill paid by the month or months. */
  protected readonly schedule = computed(() => {
    const draft = this.model();
    const schedule = scheduleOf(draft);
    const byMonth = schedule.frequency !== 'weekly' && schedule.frequency !== 'yearly';
    const fine = byMonth && this.f.due().valid() && this.f.every().valid();
    return fine ? scheduleLabel(schedule, draft.due) : null;
  });

  /** When it renews, if it does: then there's a quote to compare, and shopping around. */
  protected readonly renews = computed(() => {
    const bill = this.existing();
    return bill ? renewalDate(bill, this.store.today) : null;
  });

  /** It's moving to another provider, so ask from when. */
  protected readonly providerChanged = computed(() =>
    switchesProvider(this.model().provider, this.existing()),
  );

  /** The amount is being changed, so ask from when. */
  protected readonly priceChanged = computed(() => {
    const bill = this.existing();
    const amount = parsePounds(this.model().amount);
    return !!bill && amount !== null && amount !== priceOn(bill, this.store.today);
  });

  /** A quote accepted, or put back, in the sheet: the price and contract end follow, or Save would undo it. */
  protected renewed(bill: Bill): void {
    const { amount, contractEnd } = toDraft(bill, this.store.today);
    this.model.update((draft) => ({ ...draft, amount, contractEnd }));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const existing = this.existing();
    const saved = await submit(this.f, async () => {
      const draft = toBill(this.model(), existing, this.store.today);
      if (existing) this.store.update(existing.id, draft, existing);
      else this.added.emit(this.addNew(draft));
      return undefined;
    });
    if (saved) this.close();
    else this.focus('[aria-invalid="true"]');
  }

  /** A bill set up from an email gets that sender's emails. */
  private addNew(draft: ReturnType<typeof toBill>): Bill {
    const bill = this.store.add(draft);
    const target = this.shown();
    const sender = target && 'newIn' in target ? target.fromEmail?.sender : undefined;
    if (sender) this.store.addSender(bill, sender);
    return this.store.byId(bill.id) ?? bill;
  }

  protected remove(): void {
    const existing = this.existing();
    this.close();
    if (existing) this.deleted.emit(existing);
  }

  protected close(): void {
    this.sheet().dismiss();
  }

  private focus(selector: string): void {
    afterNextRender(
      () => this.formEl().nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
