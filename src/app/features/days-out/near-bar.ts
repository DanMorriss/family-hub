import { Component, DOCUMENT, DestroyRef, inject, model, signal } from '@angular/core';
import { focusAfterRender } from '../../shared/focus-heading';
import { FoundPlace } from '../../core/found-place';
import { AccountService } from '../../sync/account.service';
import { Near } from './days-out-view';
import { OsmCredit } from './osm-credit';
import { PlaceSearch } from './place-search';

/** Looks for days out near a town, a postcode or where someone is now, nearest first. */
@Component({
  selector: 'app-near-bar',
  imports: [OsmCredit, PlaceSearch],
  template: `
    @if (near(); as n) {
      <p class="near-now">
        Nearest to <strong>{{ n.label }}</strong> first
        <button id="near-clear" type="button" class="link-button" (click)="clear()">
          Stop<span class="visually-hidden"> showing the nearest first</span>
        </button>
      </p>
      <app-osm-credit />
    } @else {
      <div class="near-choice" [class.with-box]="account.state() === 'signed-in'">
        <app-place-search
          label="Near a town or postcode"
          fieldId="near-query"
          (picked)="nearPlace($event)"
        />
        <button id="near-me" type="button" class="button" (click)="nearMe()">
          {{ locating() ? 'Finding you…' : 'Near me now' }}
        </button>
      </div>
      <p class="error" role="alert">{{ problem() }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 1rem;
    }

    .near-choice {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 0.5rem 1rem;
    }

    app-place-search {
      flex: 0 1 28rem;
    }

    /* Level with the search box, below its label */
    .with-box #near-me {
      margin-top: 1.6rem;
    }

    .near-now {
      margin: 0;
    }

    .near-now .link-button {
      min-height: 2.75rem;
    }

    @media (max-width: 639.98px) {
      app-place-search {
        flex-basis: 100%;
      }

      .with-box #near-me {
        margin-top: 0;
      }
    }
  `,
})
export class NearBar {
  readonly near = model.required<Near | null>();

  protected readonly account = inject(AccountService);
  private readonly doc = inject(DOCUMENT);
  private readonly focusFirst = focusAfterRender();
  /** Which "Near me now" is wanted: one overtaken by another choice comes too late. */
  private wanted = 0;
  protected readonly locating = signal(false);
  protected readonly problem = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.wanted++);
  }

  protected nearPlace(place: FoundPlace): void {
    const { lat, lon } = place.location;
    this.show({ lat, lon, label: [place.name, place.area].filter(Boolean).join(', ') });
  }

  protected nearMe(): void {
    if (this.locating()) return;
    this.problem.set('');
    const geolocation = this.doc.defaultView?.navigator.geolocation;
    if (!geolocation) {
      this.problem.set("This device can't say where it is. Search for a town instead.");
      return;
    }
    this.locating.set(true);
    const request = ++this.wanted;
    geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== this.wanted) return;
        this.show({ lat: coords.latitude, lon: coords.longitude, label: 'where you are' });
      },
      (error) => {
        if (request !== this.wanted) return;
        this.locating.set(false);
        this.problem.set(
          error.code === error.PERMISSION_DENIED
            ? "Family Hub isn't allowed to see where you are. Allow location in your browser's settings, or search for a town."
            : "Couldn't find where you are. Try again, or search for a town.",
        );
      },
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  protected clear(): void {
    this.near.set(null);
    this.focusFirst(this.doc, '#near-query', '#near-me');
  }

  private show(near: Near): void {
    this.wanted++;
    this.locating.set(false);
    this.problem.set('');
    this.near.set(near);
    this.focusFirst(this.doc, '#near-clear');
  }
}
