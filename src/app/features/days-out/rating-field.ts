import { Component, computed, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

/** Chooses 1 to 5 stars: radio buttons, so the arrow keys work, shown as stars filling up. */
@Component({
  selector: 'app-rating-field',
  imports: [FormField],
  template: `
    <fieldset
      role="radiogroup"
      [attr.aria-invalid]="invalid()"
      [attr.aria-describedby]="invalid() ? 'visit-rating-error' : null"
    >
      <legend>Rating</legend>
      <div class="choices">
        @for (n of choices; track n) {
          <label [class.on]="n <= chosen()">
            <input type="radio" [value]="'' + n" [formField]="field()" />
            <span aria-hidden="true">{{ n <= chosen() ? '★' : '☆' }}</span>
            <span class="visually-hidden">{{ n }} {{ n === 1 ? 'star' : 'stars' }}</span>
          </label>
        }
      </div>
    </fieldset>
    @if (invalid()) {
      <p id="visit-rating-error" class="error">{{ field()().errors()[0].message }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 0.75rem;
    }

    fieldset {
      border: none;
      box-shadow: none;
      margin: 0;
      padding: 0;
      min-width: 0;
    }

    legend {
      padding: 0;
      font-weight: 600;
      font-size: 0.9rem;
    }

    .choices {
      display: flex;
    }

    label {
      position: relative;
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      border-radius: var(--radius-control);
      font-size: 1.9rem;
      line-height: 1;
      color: var(--muted);
      cursor: pointer;
    }

    .on {
      color: var(--primary);
    }

    /* Over the whole star, so it takes the tap, but not seen */
    input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    label:has(:focus-visible) {
      outline: 3px solid var(--focus);
      outline-offset: -2px;
    }
  `,
})
export class RatingField {
  /** '' until one is chosen, then '1' to '5'. */
  readonly field = input.required<FieldTree<string>>();

  protected readonly choices = [1, 2, 3, 4, 5];
  protected readonly chosen = computed(() => Number(this.field()().value()));
  protected readonly invalid = computed(() => this.field()().invalid() && this.field()().touched());
}
