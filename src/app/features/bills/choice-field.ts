import { Component, computed, input, linkedSignal } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

/** The select's value for the "New…" option: never one of the choices. */
const NEW = '\u0000new';

/**
 * A value chosen from those already used, such as a bill's category or the account it's paid
 * from, or a new one typed in. The new one's box shows straight after the list, so focus stays
 * on the list as someone looks through it.
 */
@Component({
  selector: 'app-choice-field',
  imports: [FormField],
  host: { class: 'field' },
  template: `
    <label [for]="fieldId()"
      >{{ label() }}
      @if (optional()) {
        <span class="muted">(optional)</span>
      }
    </label>
    <select [id]="fieldId()" (change)="choose($event)">
      <option value="" [selected]="chosen() === ''">{{ noneLabel() }}</option>
      @for (choice of choices(); track choice) {
        <option [value]="choice" [selected]="chosen() === choice">{{ choice }}</option>
      }
      <option [value]="NEW" [selected]="chosen() === NEW">{{ newLabel() }}…</option>
    </select>
    @if (chosen() === NEW) {
      <label class="new-label" [for]="fieldId() + '-new'">{{ newLabel() }}</label>
      <input
        [id]="fieldId() + '-new'"
        autocomplete="off"
        [placeholder]="placeholder()"
        [formField]="field()"
      />
    }
  `,
  styles: `
    .new-label {
      margin-top: 0.5rem;
    }
  `,
})
export class ChoiceField {
  readonly field = input.required<FieldTree<string>>();
  /** The values to choose from. */
  readonly choices = input.required<readonly string[]>();
  /** The select's id; the new one's box is this with -new. */
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  /** The first option, for none, e.g. "No category". */
  readonly noneLabel = input.required<string>();
  /** The last option, and the new one's label, e.g. "New category". */
  readonly newLabel = input.required<string>();
  readonly optional = input(false);
  readonly placeholder = input('');
  /** Starts again when this changes: the sheet opening for another bill. */
  readonly opening = input<unknown>();

  protected readonly NEW = NEW;
  /** "New…" was chosen, so its box stays even while empty. */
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
