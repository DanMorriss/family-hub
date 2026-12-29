import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListedPlace, formatMiles, lastCost } from '../../core/days-out';
import { GO_AGAIN_LABELS, PLACE_TYPE_LABELS, SETTING_LABELS } from '../../core/days-out-models';
import { PictureView } from '../../shared/picture-view';
import { Stars } from './stars';

/** One place on the Days out page: a tap anywhere on it opens it. */
@Component({
  selector: 'li[appPlaceCard]',
  imports: [PictureView, RouterLink, Stars],
  host: { class: 'card' },
  template: `
    @let p = item().place;
    @if (p.picture; as picture) {
      <app-picture class="card-picture" [picture]="picture" alt="" [square]="true" />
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
      @if (about()) {
        <p class="muted">{{ about() }}</p>
      }
      @if (comments()) {
        <p class="comments">{{ comments() }}</p>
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
