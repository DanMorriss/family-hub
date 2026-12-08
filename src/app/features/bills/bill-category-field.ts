import { Component, computed, input, linkedSignal } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

/** The select's value for "New category…": never a category's name. */
const NEW = '\u0000new';

/**
 * A bill's category: one already used or suggested, from a list, or a new one typed in. The new
 * one's field shows straight after the list, so focus stays on the list as someone looks through
 * it.
 */
@Component({
  selector: 'app-bill-category-field',
  imports: [FormField],
  template: `
    <div class="field">
      <label for="bill-category">Category</label>
      <select id="bill-category" (change)="choose($event)">
        <option value="" [selected]="chosen() === ''">No category</option>
        @for (category of choices(); track category) {
          <option [value]="category" [selected]="chosen() === category">{{ category }}</option>
        }
        <option [value]="NEW" [selected]="chosen() === NEW">New category…</option>
      </select>
    </div>
    @if (chosen() === NEW) {
      <div class="field">
        <label for="bill-category-new">New category</label>
        <input id="bill-category-new" autocomplete="off" [formField]="field()" />
      </div>
    }
  `,
})
export class BillCategoryField {
  readonly field = input.required<FieldTree<string>>();
  /** The categories to choose from. */
  readonly choices = input.required<readonly string[]>();
  /** Starts again when this changes: the sheet opening for another bill. */
  readonly opening = input<unknown>();

  protected readonly NEW = NEW;
  /** "New category…" was chosen, so its field stays even while empty. */
  private readonly adding = linkedSignal({ source: this.opening, computation: () => false });
  protected readonly chosen = computed(() => {
    const value = this.field()().value().trim();
    if (this.adding()) return NEW;
    if (!value || this.choices().includes(value)) return value;
    return NEW;
  });

  protected choose(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.adding.set(value === NEW);
    this.field()().value.set(value === NEW ? '' : value);
  }
}
