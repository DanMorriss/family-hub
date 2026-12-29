import { Component, computed, inject, input } from '@angular/core';
import { Picture } from '../core/models';
import { PictureStore } from '../core/picture-store';
import { Icon } from './icon';

/** The widest and tallest a whole picture is shown; one beyond that is cropped. */
const WIDEST = 16 / 9;
const TALLEST = 1;

/**
 * A recipe's or a place's picture. Its room is kept from the start, so nothing moves when it
 * loads, and if it isn't on this device yet it's a quiet box with an icon.
 */
@Component({
  selector: 'app-picture',
  imports: [Icon],
  host: {
    '[style.aspect-ratio]': 'ratio()',
    class: 'small-icon',
  },
  template: `
    @if (url(); as src) {
      <img [src]="src" [alt]="alt()" />
    } @else if (url() === null) {
      <app-icon name="picture" />
      @if (alt()) {
        <span class="visually-hidden">{{ alt() }}, not on this device yet</span>
      }
    }
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      place-items: center;
      overflow: hidden;
      border-radius: var(--radius);
      background: var(--fill);
      color: var(--muted);
    }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class PictureView {
  readonly picture = input.required<Picture>();
  /** What to call it; '' where the words beside it say it all, as on a card. */
  readonly alt = input.required<string>();
  /** A square, as on a card, rather than its own shape. */
  readonly square = input(false);

  private readonly store = inject(PictureStore);
  protected readonly url = computed(() => this.store.url(this.picture().id)());
  protected readonly ratio = computed(() => {
    const { width, height } = this.picture();
    if (this.square() || !(width > 0 && height > 0)) return 1;
    return Math.min(WIDEST, Math.max(TALLEST, width / height));
  });
}
