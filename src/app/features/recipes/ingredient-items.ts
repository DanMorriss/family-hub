import { Component, input } from '@angular/core';
import { Ingredient } from '../../core/models';
import { QuantityPipe } from '../../shared/quantity.pipe';

/** A recipe's ingredients, amount first, as the items of the list it's put on. */
@Component({
  selector: 'ul[appIngredientItems]',
  imports: [QuantityPipe],
  template: `
    @for (ingredient of appIngredientItems(); track $index) {
      <li>
        @if (ingredient.quantity !== null) {
          <strong>{{ ingredient.quantity | quantity: ingredient.unit }}</strong>
        }
        {{ ingredient.name }}
      </li>
    }
  `,
})
export class IngredientItems {
  readonly appIngredientItems = input.required<Ingredient[]>();
}
