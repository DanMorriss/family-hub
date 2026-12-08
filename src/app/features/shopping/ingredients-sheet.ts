import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { normalizeName } from '../../core/ingredient-utils';
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, Unit } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { QuantityPipe } from '../../shared/quantity.pipe';
import { Sheet } from '../../shared/sheet';

/** One of the recipe's ingredients, and whether it goes on the list. */
interface Choice {
  key: string;
  name: string;
  quantity: number | null;
  unit: Unit | null;
  add: boolean;
}

/** What was chosen for a planned recipe: how many of its ingredients went on the list. */
export interface ChosenIngredients {
  id: string;
  name: string;
  added: number;
}

/**
 * A planned recipe's ingredients, for the amounts it's planned for, each ticked to go on the
 * shopping list: untick what's in already. Open while `dishId` is set.
 */
@Component({
  selector: 'app-ingredients-sheet',
  imports: [DatePipe, FormField, QuantityPipe, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!dishId()"
      class="picker ingredients-sheet"
      aria-labelledby="ingredients-title"
      aria-describedby="ingredients-hint"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      @if (shown(); as s) {
        <form class="picker-body" novalidate (submit)="save($event)">
          <h2 id="ingredients-title">{{ s.name }}</h2>
          <p id="ingredients-hint" class="muted">
            {{ s.date | date: 'EEEE' }} {{ s.meal }}, for {{ s.servings }}. Untick what you have.
          </p>
          <ul class="plain-list choices">
            @for (choice of model(); track $index; let i = $index) {
              <li>
                <label>
                  <input type="checkbox" [formField]="choices[i].add" />
                  <span>{{ choice.name }}</span>
                  @if (choice.quantity !== null) {
                    <span class="muted"
                      ><span class="visually-hidden">,&ngsp;</span
                      >{{ choice.quantity | quantity: choice.unit }}</span
                    >
                  }
                </label>
              </li>
            }
          </ul>
          <div class="picker-footer">
            <button type="button" class="button" (click)="close()">Cancel</button>
            <button type="submit" class="button primary">{{ saveLabel() }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
  styles: `
    .choices label {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 2.75rem;
      cursor: pointer;
    }
    .choices input {
      width: 1.25rem;
      height: 1.25rem;
      min-height: 0;
      margin: 0;
      flex-shrink: 0;
      accent-color: var(--primary);
    }
    .choices .muted {
      margin-left: auto;
    }
    .picker-footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
    }
  `,
})
export class IngredientsSheet {
  /** The planned recipe; null to close. */
  readonly dishId = input<string | null>(null);
  readonly chosen = output<ChosenIngredients>();
  readonly closed = output<void>();

  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly sheet = viewChild.required(Sheet);

  /** The last one shown stays while the sheet moves away. */
  private readonly shownId = linkedSignal<string | null, string | null>({
    source: this.dishId,
    computation: (id, previous) => id ?? previous?.value ?? null,
  });
  protected readonly shown = computed(() => {
    const id = this.shownId();
    const dish = id ? this.plan.dish(id) : undefined;
    const recipe = dish && this.recipes.byId(dish.recipeId);
    if (!dish || !recipe) return null;
    return { ...dish, name: recipe.name, recipe, meal: MEAL_LABELS[dish.meal].toLowerCase() };
  });

  /** Ticked as they are on the list now: all of them, for one not on it yet. */
  protected readonly model = linkedSignal<string | null, Choice[]>({
    source: this.dishId,
    computation: (id, previous) => {
      const s = this.shown();
      if (!id || !s) return previous?.value ?? [];
      const leftOut = new Set(s.onList === false ? [] : (s.leftOut ?? []));
      const scale = s.servings / s.recipe.servings;
      // Each row a new object: Signal Forms tracks rows by identity (CLAUDE.md)
      return s.recipe.ingredients.map((ingredient) => ({
        key: normalizeName(ingredient.name),
        name: ingredient.name,
        quantity: ingredient.quantity === null ? null : ingredient.quantity * scale,
        unit: ingredient.unit,
        add: !leftOut.has(normalizeName(ingredient.name)),
      }));
    },
  });
  protected readonly choices = form(this.model);

  protected readonly saveLabel = computed(() => {
    const count = this.model().filter((c) => c.add).length;
    if (count === 0) return 'Leave them all off';
    return `Add ${count} ${count === 1 ? 'item' : 'items'}`;
  });

  protected save(event: Event): void {
    event.preventDefault();
    const s = this.shown();
    if (!s) return;
    const choices = this.model();
    const leftOut = [...new Set(choices.filter((c) => !c.add).map((c) => c.key))];
    this.plan.chooseIngredients(s.id, leftOut, new Set(choices.map((c) => c.key)).size);
    this.chosen.emit({ id: s.id, name: s.name, added: choices.filter((c) => c.add).length });
    this.close();
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
