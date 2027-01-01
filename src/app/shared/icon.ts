import { Component, computed, input } from '@angular/core';

/** The Shopping tab's, too (sections.ts). */
export const CART =
  'M3 4h2.2l2.3 11h11L21 8H6' +
  'M7.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M15.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0';

/** The outlined icons buttons use, drawn as strokes on a 24 × 24 grid. */
const ICONS = {
  back: 'm15 6-6 6 6 6',
  bin: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  calendar: 'M5 6h14v14H5zM5 11h14M9 3v4M15 3v4',
  cart: CART,
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  forward: 'm9 6 6 6-6 6',
  move: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  pencil: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l4.5 4.5',
  tag: 'M4 4h8l8.5 8.5-8 8L4 12zM8 8h.01',
  untick: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5',
} as const;

/**
 * An icon in a button (.icon-button, or .small-icon beside words), which set its size and colour.
 * It's hidden from screen readers, so the button needs words of its own.
 */
@Component({
  selector: 'app-icon',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class Icon {
  readonly name = input.required<keyof typeof ICONS>();
  protected readonly path = computed(() => ICONS[this.name()]);
}
