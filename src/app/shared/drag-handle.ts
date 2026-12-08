import { Component, input } from '@angular/core';

/** The text every drag handle is described by: put it once on the page, with this id. */
export const REORDER_HINT_ID = 'reorder-hint';
export const REORDER_HINT = 'Drag, or press the up and down arrow keys, to move it.';

/** The grip an item in a list is dragged by (shared/reorder.ts). */
@Component({
  selector: 'button[appDragHandle]',
  host: {
    type: 'button',
    class: 'drag-handle',
    'data-reorder-handle': '',
    '[attr.aria-label]': 'label()',
    '[attr.aria-describedby]': 'hintId',
  },
  template: `
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle cx="7" cy="5" r="1.6" />
      <circle cx="13" cy="5" r="1.6" />
      <circle cx="7" cy="10" r="1.6" />
      <circle cx="13" cy="10" r="1.6" />
      <circle cx="7" cy="15" r="1.6" />
      <circle cx="13" cy="15" r="1.6" />
    </svg>
  `,
})
export class DragHandle {
  /** e.g. "Move Buy milk". */
  readonly label = input.required<string>();
  protected readonly hintId = REORDER_HINT_ID;
}
