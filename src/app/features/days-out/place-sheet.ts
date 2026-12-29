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
import { milesBetween } from '../../core/days-out';
import {
  FACILITIES,
  FACILITY_LABELS,
  PLACE_TYPES,
  PLACE_TYPE_LABELS,
  Place,
  PlaceLocation,
  Point,
} from '../../core/days-out-models';
import { DaysOutStore } from '../../core/days-out-store';
import { FoundPlace } from '../../core/found-place';
import { focusAfterRender } from '../../shared/focus-heading';
import { PictureChoice, PictureField } from '../../shared/picture-field';
import { Sheet } from '../../shared/sheet';
import { DaysOutView } from './days-out-view';
import { PlaceForm, placeForm, placeSchema, toPlace } from './days-out-drafts';
import { PinPicker } from './pin-picker';
import { PlaceSearch } from './place-search';

/** How the address of somewhere without one starts. */
const PINNED = 'Pin at ';

/** A place to change, a new one, or nothing. */
export type PlaceSheetTarget = Place | 'new' | null;

const placeOf = (target: PlaceSheetTarget) => (target === 'new' ? null : target);

/** Adds somewhere for a day out, or changes one. Finding it fills in its name and location. */
@Component({
  selector: 'app-place-sheet',
  imports: [FormField, PictureField, PinPicker, PlaceSearch, Sheet],
  templateUrl: './place-sheet.html',
  styleUrl: './place-sheet.css',
})
export class PlaceSheet {
  readonly target = input<PlaceSheetTarget>(null);
  readonly closed = output<void>();
  readonly added = output<Place>();

  private readonly store = inject(DaysOutStore);
  private readonly view = inject(DaysOutView);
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
  protected readonly picture = linkedSignal<PlaceSheetTarget, PictureChoice>({
    source: this.target,
    computation: (target, previous) =>
      target ? (placeOf(target)?.picture ?? null) : (previous?.value ?? null),
  });
  private readonly pictureField = viewChild.required(PictureField);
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

  /** Choosing a spot on the map, in place of the rest of the form. */
  protected readonly pinning = linkedSignal<PlaceSheetTarget, boolean>({
    source: this.target,
    computation: (target, previous) => (target ? false : (previous?.value ?? false)),
  });
  /** Where the map opens: at the place, or where they're looking, or around the others. */
  protected readonly pinStart = computed<readonly Point[]>(() => {
    const known = this.location() ?? this.view.near();
    if (known) return [known];
    return this.store.summaries().flatMap((s) => s.place.location ?? []);
  });

  /** A found address still holds if its pin is only nudged, as to the car park. */
  protected pinned({ lat, lon }: Point): void {
    const before = this.location();
    const nudged =
      before && !before.address.startsWith(PINNED) && milesBetween(before, { lat, lon }) < 0.25;
    const address = nudged ? before.address : `${PINNED}${lat}, ${lon}`;
    this.location.set({ lat, lon, address });
    this.pinning.set(false);
    this.focus('#place-pin');
  }

  protected stopPinning(): void {
    this.pinning.set(false);
    this.focus('#place-pin');
  }

  protected removeLocation(): void {
    this.location.set(null);
    this.focus('#place-find', '#place-name');
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const existing = this.existing();
    let place: Place | undefined;
    const valid = await submit(this.f, async () => {
      const [written, location] = [this.model(), this.location()];
      const picture = await this.pictureField().save();
      // It says what's wrong, and has focus; or this has been closed
      if (picture === undefined) return undefined;
      const draft = toPlace(written, location, picture);
      place = existing ?? this.store.add(draft);
      if (existing) this.store.update(existing, draft);
      return undefined;
    });
    if (!valid) this.focus('[aria-invalid="true"]');
    if (!place) return;
    this.close();
    if (!existing) this.added.emit(place);
  }

  protected close(): void {
    this.sheet().dismiss();
  }

  private focus(...selectors: string[]): void {
    this.focusFirst(this.formEl().nativeElement, ...selectors);
  }
}
