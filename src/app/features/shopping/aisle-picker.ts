import {
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  linkedSignal,
  output,
  viewChildren,
} from '@angular/core';
import { AISLES, AISLE_LABELS, Aisle, ShoppingItem } from '../../core/models';
import { Sheet } from '../../shared/sheet';

/** Asks which aisle an item on the shopping list is in. Open while `item` is set. */
@Component({
  selector: 'app-aisle-picker',
  imports: [Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!item()"
      class="picker"
      aria-labelledby="aisle-picker-title"
      aria-describedby="aisle-picker-hint"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <h2 id="aisle-picker-title">Which aisle is {{ shown()?.name }} in?</h2>
        <p id="aisle-picker-hint" class="muted">It'll be there every week.</p>
        <ul class="picker-list">
          @for (aisle of aisles; track aisle) {
            <li>
              @let current = aisle === shown()?.aisle;
              <button
                #choice
                type="button"
                [attr.aria-current]="current ? 'true' : null"
                (click)="picked.emit(aisle)"
              >
                <span>{{ labels[aisle] }}</span>
                @if (current) {
                  <span class="muted">Now</span>
                }
              </button>
            </li>
          }
        </ul>
        <div class="picker-footer">
          <button type="button" class="button" (click)="closed.emit()">Cancel</button>
        </div>
      </div>
    </dialog>
  `,
})
export class AislePicker {
  readonly item = input<ShoppingItem | null>(null);
  readonly picked = output<Aisle>();
  readonly closed = output<void>();

  /** Still the item while the sheet moves away, after `item` has gone. */
  protected readonly shown = linkedSignal<ShoppingItem | null, ShoppingItem | null>({
    source: this.item,
    computation: (item, before) => item ?? before?.value ?? null,
  });
  protected readonly aisles = AISLES;
  private readonly choices = viewChildren<ElementRef<HTMLButtonElement>>('choice');

  constructor() {
    // Opens on the aisle it's in now, rather than the first
    afterRenderEffect(() => {
      if (!this.item()) return;
      this.choices()
        .map((c) => c.nativeElement)
        .find((b) => b.getAttribute('aria-current') === 'true')
        ?.focus();
    });
  }
  protected readonly labels = AISLE_LABELS;
}
