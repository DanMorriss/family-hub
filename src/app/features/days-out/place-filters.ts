import { Component, computed, model, output } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { NO_PLACE_FILTERS, PlaceFilters as Filters, isFilteringPlaces } from '../../core/days-out';
import { PLACE_TYPES, PLACE_TYPE_LABELS } from '../../core/days-out-models';

/** Narrows the Days out page: search, been or not, type, stars, a rainy day and free. */
@Component({
  selector: 'app-place-filters',
  imports: [FormField],
  template: `
    <form
      class="filter-bar"
      role="search"
      aria-label="Filter days out"
      (submit)="$event.preventDefault()"
    >
      <div class="field search">
        <label for="place-search">Search</label>
        <input id="place-search" type="search" autocomplete="off" [formField]="f.search" />
      </div>
      <div class="field">
        <label for="place-status">Show</label>
        <select id="place-status" [formField]="f.status">
          <option value="">Everywhere</option>
          <option value="been">Been to</option>
          <option value="want">Want to go</option>
        </select>
      </div>
      <div class="field">
        <label for="place-type-filter">Type</label>
        <select id="place-type-filter" [formField]="f.type">
          <option value="">All types</option>
          @for (type of types; track type) {
            <option [value]="type">{{ typeLabels[type] }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="place-stars">Rating</label>
        <select id="place-stars" [formField]="f.minRating">
          <option value="">Any rating</option>
          <option value="5">5 stars</option>
          <option value="4">4 stars or more</option>
          <option value="3">3 stars or more</option>
        </select>
      </div>
      <div class="toggles">
        <label>
          <input type="checkbox" [formField]="f.rainyDay" />
          Good for a rainy day
        </label>
        <label>
          <input type="checkbox" [formField]="f.free" />
          Free
        </label>
        @if (filtering()) {
          <button type="button" class="link-button" (click)="clear()">Clear filters</button>
        }
      </div>
    </form>
  `,
})
export class PlaceFilters {
  readonly filters = model.required<Filters>();

  /** The button that clears them has gone, so focus needs somewhere to go. */
  readonly cleared = output<void>();

  protected readonly types = PLACE_TYPES;
  protected readonly typeLabels = PLACE_TYPE_LABELS;
  protected readonly f = form(this.filters);
  protected readonly filtering = computed(() => isFilteringPlaces(this.filters()));

  protected clear(): void {
    this.filters.set(NO_PLACE_FILTERS);
    this.cleared.emit();
  }
}
