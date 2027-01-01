import { Component, computed, input } from '@angular/core';

/** A rating as stars, to the nearest whole one, with the number beside them: ★★★★☆ 4.3. */
@Component({
  selector: 'app-stars',
  template: `
    <span class="stars" aria-hidden="true">{{ stars() }}</span>
    <span aria-hidden="true">{{ number() }}</span>
    <span class="visually-hidden">{{ number() }} out of 5 stars</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 600;
    }

    .stars {
      /* --star: over a picture, where --primary wouldn't show */
      color: var(--star, var(--primary));
      letter-spacing: 0.05em;
    }
  `,
})
export class Stars {
  readonly rating = input.required<number>();

  protected readonly stars = computed(() => {
    const full = Math.round(this.rating());
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  });
  protected readonly number = computed(() => String(Math.round(this.rating() * 10) / 10));
}
