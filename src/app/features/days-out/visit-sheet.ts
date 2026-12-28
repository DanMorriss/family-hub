import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { FormField, form, submit } from '@angular/forms/signals';
import { toIsoDate } from '../../core/date-utils';
import { GO_AGAIN_LABELS, Place, Visit } from '../../core/days-out-models';
import { DaysOutStore } from '../../core/days-out-store';
import { focusAfterRender } from '../../shared/focus-heading';
import { Sheet } from '../../shared/sheet';
import { VisitForm, toVisit, visitForm, visitSchema } from './days-out-drafts';
import { RatingField } from './rating-field';

/** A visit to change, a new one, or nothing. */
export type VisitSheetTarget = Visit | 'new' | null;

const visitOf = (target: VisitSheetTarget) => (target === 'new' ? null : target);
const today = () => toIsoDate(new Date());

/** Notes a visit to a place: when, how many stars, what it cost and how it was. */
@Component({
  selector: 'app-visit-sheet',
  imports: [FormField, RatingField, Sheet],
  templateUrl: './visit-sheet.html',
  styles: `
    .field > textarea,
    .field > select {
      width: 100%;
    }
  `,
})
export class VisitSheet {
  readonly place = input.required<Place>();
  readonly target = input<VisitSheetTarget>(null);
  readonly closed = output<void>();
  readonly deleted = output<Visit>();

  private readonly store = inject(DaysOutStore);
  private readonly sheet = viewChild.required(Sheet);
  private readonly formEl = viewChild.required<ElementRef<HTMLElement>>('formEl');
  private readonly focusFirst = focusAfterRender();
  protected readonly goAgain = GO_AGAIN_LABELS;

  // Each starts afresh on opening, and stays as it was while the sheet moves away
  private readonly shown = linkedSignal<VisitSheetTarget, VisitSheetTarget>({
    source: this.target,
    computation: (target, previous) => target ?? previous?.value ?? null,
  });
  protected readonly existing = computed(() => visitOf(this.shown()));
  private readonly model = linkedSignal<VisitSheetTarget, VisitForm>({
    source: this.target,
    computation: (target, previous) =>
      target ? visitForm(visitOf(target), today()) : (previous?.value ?? visitForm(null, today())),
  });
  protected readonly f = form(this.model, visitSchema(today));

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const existing = this.existing();
    const saved = await submit(this.f, async () => {
      const draft = toVisit(this.model());
      this.store.keep(this.place());
      if (existing) this.store.updateVisit(existing, draft);
      else this.store.addVisit(this.place().id, draft);
      return undefined;
    });
    if (saved) this.close();
    else {
      this.focusFirst(
        this.formEl().nativeElement,
        'input[aria-invalid="true"], [aria-invalid="true"] input',
      );
    }
  }

  protected remove(visit: Visit): void {
    this.close();
    this.deleted.emit(visit);
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
