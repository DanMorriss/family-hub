import { Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NO_PLACE_FILTERS, listPlaces } from '../../core/days-out';
import { DaysOutStore } from '../../core/days-out-store';
import { Place } from '../../core/days-out-models';
import { focusAfterRender } from '../../shared/focus-heading';
import { DaysOutView } from './days-out-view';
import { NearBar } from './near-bar';
import { PlaceCard } from './place-card';
import { PlaceFilters } from './place-filters';
import { PlaceSheet, PlaceSheetTarget } from './place-sheet';

/** Places the household has been to, with how they were, and those it wants to go to. */
@Component({
  selector: 'app-days-out',
  imports: [NearBar, PlaceCard, PlaceFilters, PlaceSheet],
  template: `
    <div class="page-header">
      <div>
        <h1>Days out</h1>
        @if (all().length) {
          <p class="subtitle">{{ been() }} been to · {{ all().length - been() }} to go to</p>
        }
      </div>
      <button type="button" class="button primary" (click)="sheet.set('new')">Add place</button>
    </div>

    @if (all().length) {
      <app-near-bar [(near)]="view.near" />
      <app-place-filters [(filters)]="view.filters" (cleared)="focusSearch()" />
      <p class="visually-hidden" aria-live="polite">
        {{ listed().length }} {{ listed().length === 1 ? 'place' : 'places' }} shown
      </p>
      @if (listed().length) {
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
})
export class DaysOut {
  protected readonly view = inject(DaysOutView);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly focusFirst = focusAfterRender();
  protected readonly all = inject(DaysOutStore).summaries;
  protected readonly been = computed(() => this.all().filter((s) => s.visits.length).length);
  protected readonly listed = computed(() =>
    listPlaces(this.all(), this.view.filters(), this.view.near()),
  );
  protected readonly sheet = signal<PlaceSheetTarget>(null);

  protected clearFilters(): void {
    this.view.filters.set(NO_PLACE_FILTERS);
    this.focusSearch();
  }

  protected focusSearch(): void {
    this.focusFirst(this.doc, '#place-search');
  }

  /** On to its page, to add a visit. */
  protected open(place: Place): void {
    void this.router.navigate(['/days-out', place.id]);
  }
}
