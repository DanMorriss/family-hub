import { Component, ElementRef, computed, output, signal, viewChild } from '@angular/core';
import { parseIngredientList } from '../../core/ingredient-parser';
import { formatQuantity } from '../../core/ingredient-utils';
import { AISLE_LABELS, Ingredient } from '../../core/models';

/** A "Paste a list" button and the dialog that turns a pasted ingredients list into rows. */
@Component({
  selector: 'app-ingredient-paste',
  template: `
    <button type="button" id="paste-ingredients" class="button" (click)="open()">
      Paste a list
    </button>
    <dialog
      #dialog
      class="picker"
      aria-labelledby="paste-title"
      (close)="text.set('')"
      (click)="onDialogClick($event)"
    >
      <form class="picker-body" (submit)="add($event)">
        <h2 id="paste-title">Paste ingredients</h2>
        <label for="paste-text">One ingredient per line</label>
        <p class="hint" id="paste-hint">
          For example "2 x 400g tins chopped tomatoes" or "1½ tbsp olive oil". Check the aisles
          afterwards: they're a best guess.
        </p>
        <textarea
          #area
          id="paste-text"
          rows="8"
          aria-describedby="paste-hint"
          [value]="text()"
          (input)="text.set(area.value)"
          autofocus
        ></textarea>
        @if (parsed().length) {
          <h3 class="paste-preview-title">Adds {{ parsed().length }} {{ noun() }}</h3>
          <ul class="paste-preview">
            @for (item of parsed(); track $index) {
              <li>
                @if (item.quantity !== null) {
                  <strong>{{ amount(item) }}</strong>
                }
                {{ item.name }}
                <span class="muted">· {{ aisleLabels[item.aisle] }}</span>
              </li>
            }
          </ul>
        }
        <div class="picker-footer">
          <button type="button" class="button" (click)="close()">Cancel</button>
          <button type="submit" class="button primary" [disabled]="!parsed().length">
            Add {{ noun() }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class IngredientPaste {
  readonly added = output<Ingredient[]>();

  protected readonly aisleLabels = AISLE_LABELS;
  protected readonly text = signal('');
  protected readonly parsed = computed(() => parseIngredientList(this.text()));
  protected readonly noun = computed(() =>
    this.parsed().length === 1 ? 'ingredient' : 'ingredients',
  );
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected amount(item: Ingredient): string {
    return formatQuantity(item.quantity, item.unit);
  }

  protected open(): void {
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected add(event: Event): void {
    event.preventDefault();
    const items = this.parsed();
    if (!items.length) return;
    this.close();
    this.added.emit(items);
  }

  /** Clicking the dimmed backdrop (outside the dialog box) closes it. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }
}
