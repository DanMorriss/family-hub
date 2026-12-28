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
import {
  FACILITIES,
  FACILITY_LABELS,
  PLACE_TYPES,
  PLACE_TYPE_LABELS,
  Place,
  PlaceLocation,
} from '../../core/days-out-models';
import { DaysOutStore } from '../../core/days-out-store';
import { FoundPlace } from '../../core/found-place';
import { focusAfterRender } from '../../shared/focus-heading';
import { Sheet } from '../../shared/sheet';
import { PlaceForm, placeForm, placeSchema, toPlace } from './days-out-drafts';
import { PlaceSearch } from './place-search';

/** A place to change, a new one, or nothing. */
export type PlaceSheetTarget = Place | 'new' | null;

const placeOf = (target: PlaceSheetTarget) => (target === 'new' ? null : target);

/** Adds somewhere for a day out, or changes one. Finding it fills in its name and location. */
@Component({
  selector: 'app-place-sheet',
  imports: [FormField, PlaceSearch, Sheet],
  templateUrl: './place-sheet.html',
  styleUrl: './place-sheet.css',
})
export class PlaceSheet {
  readonly target = input<PlaceSheetTarget>(null);
  readonly closed = output<void>();
  readonly added = output<Place>();

  private readonly store = inject(DaysOutStore);
  private readonly sheet = viewChild.required(Sheet);
  private readonly formEl = viewChild.required<ElementRef<HTMLElement>>('formEl');
  private readonly focusFirst = focusAfterRender();
  protected readonly types = PLACE_TYPES;
  protected readonly typeLabels = PLACE_TYPE_LABELS;
  protected readonly facilities = FACILITIES;
  protected readonly facilityLabels = FACILITY_LABELS;

  // Each starts afresh on opening, and stays as it was while the sheet moves away
  private readonly shown = linkedSignal<PlaceSheetTarget, PlaceSheetTarget>({
    source: this.target,
    computation: (target, previous) => target ?? previous?.value ?? null,
  });
  protected readonly existing = computed(() => placeOf(this.shown()));
  protected readonly model = linkedSignal<PlaceSheetTarget, PlaceForm>({
    source: this.target,
    computation: (target, previous) =>
      target ? placeForm(placeOf(target)) : (previous?.value ?? placeForm(null)),
  });
  protected readonly location = linkedSignal<PlaceSheetTarget, PlaceLocation | null>({
    source: this.target,
    computation: (target, previous) =>
      target ? (placeOf(target)?.location ?? null) : (previous?.value ?? null),
  });
  protected readonly f = form(this.model, placeSchema);

  /** What the last place found filled in, so finding another replaces it. */
  private readonly filledIn = linkedSignal<PlaceSheetTarget, FoundPlace | null>({
    source: this.target,
    computation: () => null,
  });

  /** Fills in the name and area, keeping what someone has written there themselves. */
  protected found(place: FoundPlace): void {
    const last = this.filledIn();
    this.filledIn.set(place);
    this.location.set(place.location);
    this.model.update((m) => ({
      ...m,
      name: !m.name.trim() || m.name === last?.name ? place.name : m.name,
      area: !m.area.trim() || m.area === last?.area ? place.area : m.area,
    }));
    this.focus('#place-location-remove');
  }

  protected removeLocation(): void {
    this.location.set(null);
    this.focus('#place-find', '#place-name');
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const existing = this.existing();
    let added: Place | undefined;
    const saved = await submit(this.f, async () => {
      const draft = toPlace(this.model(), this.location());
      if (existing) this.store.update(existing, draft);
      else added = this.store.add(draft);
      return undefined;
    });
    if (!saved) {
      this.focus('[aria-invalid="true"]');
      return;
    }
    this.close();
    if (added) this.added.emit(added);
  }

  protected close(): void {
    this.sheet().dismiss();
  }

  private focus(...selectors: string[]): void {
    this.focusFirst(this.formEl().nativeElement, ...selectors);
  }
}
