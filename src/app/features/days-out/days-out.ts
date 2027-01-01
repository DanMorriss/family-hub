import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { NO_PLACE_FILTERS, listPlaces } from '../../core/days-out';
import { DaysOutStore } from '../../core/days-out-store';
import { Place } from '../../core/days-out-models';
import { focusAfterRender } from '../../shared/focus-heading';
import { Icon } from '../../shared/icon';
import { SearchBox } from '../../shared/search-box';
import { prefersReducedMotion } from '../../shared/spring';
import { DaysOutView } from './days-out-view';
import { NearBar } from './near-bar';
import { PlaceCard } from './place-card';
import { PlaceFilters } from './place-filters';
import { PlacesMap } from './places-map';
import { PlaceSheet, PlaceSheetTarget } from './place-sheet';
import { Tooltip } from '../../shared/tooltip';

/** Places the household has been to, with how they were, and those it wants to go to. */
@Component({
  selector: 'app-days-out',
  imports: [Tooltip, Icon, NearBar, PlaceCard, PlaceFilters, PlaceSheet, PlacesMap, SearchBox],
  template: `
    <div class="page-header">
      <div>
        <h1>Days out</h1>
        @if (all().length) {
          <p class="subtitle">{{ been() }} been to · {{ all().length - been() }} to go to</p>
        }
      </div>
      <div class="actions">
        @if (all().length) {
          <app-search-box
            boxId="place-search"
            label="Search days out"
            [query]="view.filters().search"
            (queryChange)="search($event)"
          />
        }
        <button
          type="button"
          class="icon-button primary"
          appTooltip="Add place"
          (click)="sheet.set('new')"
        >
          <app-icon name="plus" />
          <span class="visually-hidden">Add place</span>
        </button>
      </div>
    </div>

    @if (all().length) {
      <app-near-bar [(near)]="view.near" />
      <app-place-filters [(filters)]="view.filters" (cleared)="focusSearch()" />
      <p class="visually-hidden" aria-live="polite">
        {{ listed().length }} {{ listed().length === 1 ? 'place' : 'places' }} shown
      </p>
      <div class="view-switch" role="group" aria-label="Show as">
        <button
          type="button"
          class="button"
          [attr.aria-pressed]="!view.onMap()"
          (click)="view.onMap.set(false)"
        >
          List
        </button>
        <button type="button" class="button" [attr.aria-pressed]="view.onMap()" (click)="showMap()">
          Map
        </button>
      </div>
      @if (listed().length && view.onMap()) {
        <app-places-map [items]="listed()" [near]="view.near()" />
      } @else if (listed().length) {
        <ul class="card-list">
          @for (item of listed(); track item.place.id) {
            <li appPlaceCard [item]="item"></li>
          }
        </ul>
      } @else {
        <div class="empty-state">
          <p>No places match these filters.</p>
          <button type="button" class="button" (click)="clearFilters()">Clear filters</button>
        </div>
      }
    } @else {
      <div class="empty-state">
        <p>
          Nowhere yet. Add places you've been, with how they were, or somewhere you'd like to go.
        </p>
        <button type="button" class="button primary" (click)="sheet.set('new')">
          Add your first place
        </button>
      </div>
    }

    <app-place-sheet [target]="sheet()" (closed)="sheet.set(null)" (added)="open($event)" />
  `,
  styles: `
    .view-switch {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }

    .view-switch [aria-pressed='true'] {
      border-color: var(--primary);
      background: var(--primary-soft);
      color: var(--primary);
      font-weight: 700;
    }
  `,
})
export class DaysOut {
  protected readonly view = inject(DaysOutView);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly focusFirst = focusAfterRender();
  protected readonly all = inject(DaysOutStore).summaries;
  protected readonly been = computed(() => this.all().filter((s) => s.visits.length).length);
  protected readonly listed = computed(() =>
    listPlaces(this.all(), this.view.filters(), this.view.near()),
  );
  protected readonly sheet = signal<PlaceSheetTarget>(null);

  /** Brings the map into view too: on a phone it starts below the filters. */
  protected showMap(): void {
    this.view.onMap.set(true);
    afterNextRender(
      () =>
        this.doc.querySelector('.places-map')?.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        }),
      { injector: this.injector },
    );
  }

  protected search(search: string): void {
    this.view.filters.update((f) => ({ ...f, search }));
  }

  protected clearFilters(): void {
    this.view.filters.set(NO_PLACE_FILTERS);
    this.focusSearch();
  }

  protected focusSearch(): void {
    this.focusFirst(this.doc, '#place-search-open');
  }

  /** On to its page, to add a visit. */
  protected open(place: Place): void {
    void this.router.navigate(['/days-out', place.id]);
  }
}
