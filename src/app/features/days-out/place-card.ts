import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListedPlace, formatMiles, lastCost } from '../../core/days-out';
import { GO_AGAIN_LABELS, PLACE_TYPE_LABELS, SETTING_LABELS } from '../../core/days-out-models';
import { PictureView } from '../../shared/picture-view';
import { Stars } from './stars';

/**
 * One place on the Days out page: a tap anywhere on it opens it. One with a picture is filled by
 * it, with only the main points over the foot of it: the rest is on the place's own page.
 */
@Component({
  selector: 'li[appPlaceCard]',
  imports: [PictureView, RouterLink, Stars],
  host: { class: 'card', '[class.pictured]': '!!item().place.picture' },
  template: `
    @let p = item().place;
    @if (p.picture; as picture) {
      <app-picture class="backdrop" [picture]="picture" alt="" />
    }
    <div class="card-body">
      <h2 class="card-title">
        <a [routerLink]="['/days-out', p.id]">{{ p.name }}</a>
      </h2>
      @if (where()) {
        <p class="muted">{{ where() }}</p>
      }
      <p class="verdict">
        @if (item().rating; as rating) {
          <app-stars [rating]="rating" />
        }
        @for (tag of tags(); track tag) {
          <span class="tag">{{ tag }}</span>
        }
      </p>
      @if (!p.picture) {
        @if (about()) {
          <p class="muted">{{ about() }}</p>
        }
        @if (comments()) {
          <p class="comments">{{ comments() }}</p>
        }
      }
    </div>
  `,
  styles: `
    .verdict {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.5rem;
      margin: 0.35rem 0;
    }

    .tag {
      font-size: 0.875rem;
    }

    .comments {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      margin-top: 0.35rem;
    }

    :host(.pictured) {
      --star: var(--on-picture);
      display: flex;
      align-items: flex-end;
      min-height: 16rem;
      padding: 0;
      border: 0;
      overflow: hidden;
      isolation: isolate;
    }

    /* Behind the words, which aren't positioned, as the title's link must cover the whole card */
    .backdrop {
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      border-radius: 0;
    }

    :host(.pictured) .card-body {
      padding: 3.5rem 1rem 0.875rem;
      background: var(--picture-fade);
      color: var(--on-picture);
      overflow-wrap: anywhere;
      /* Printing leaves backgrounds out, and the words are white */
      print-color-adjust: exact;
    }

    :host(.pictured) .card-title {
      font-size: 1.45rem;
    }

    :host(.pictured) :is(.card-title a, .muted) {
      color: inherit;
    }

    :host(.pictured) .verdict {
      margin-bottom: 0;
    }
  `,
})
export class PlaceCard {
  readonly item = input.required<ListedPlace>();

  protected readonly where = computed(() => {
    const { place, miles } = this.item();
    return [place.area, miles === null ? '' : formatMiles(miles)].filter(Boolean).join(' · ');
  });
  protected readonly tags = computed(() => {
    const { visits } = this.item();
    if (!visits.length) return ['Want to go'];
    const again = visits[0].goAgain;
    return [again ? GO_AGAIN_LABELS[again] : '', lastCost(visits) === 0 ? 'Free' : ''].filter(
      Boolean,
    );
  });
  protected readonly about = computed(() => {
    const { type, setting } = this.item().place;
    return [type ? PLACE_TYPE_LABELS[type] : '', setting ? SETTING_LABELS[setting] : '']
      .filter(Boolean)
      .join(' · ');
  });
  /** What was last said about it. */
  protected readonly comments = computed(
    () => this.item().visits.find((v) => v.comments)?.comments ?? '',
  );
}
