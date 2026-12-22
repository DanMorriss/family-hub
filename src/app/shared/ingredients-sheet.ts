import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { formatQuantity, normalizeName } from '../core/ingredient-utils';
import { MealPlanStore } from '../core/meal-plan-store';
import { MEAL_LABELS, ShoppingItem, Unit, onShoppingList } from '../core/models';
import { RecipeStore } from '../core/recipe-store';
import { ShoppingListService } from '../core/shopping-list.service';
import { QuantityPipe } from './quantity.pipe';
import { Sheet } from './sheet';
import { UndoService } from './undo';

/** One of the recipe's ingredients, and whether it goes on the list. */
interface Choice {
  key: string;
  name: string;
  quantity: number | null;
  unit: Unit | null;
  add: boolean;
  /**
   * What's on the list already by that name, from other recipes or added by hand ("2 on the
   * list"), or null.
   */
  onList: string | null;
}

/**
 * What's on the list by one name, as "2 on the list", or "On the list" when nothing there has an
 * amount; "ticked off" when it's all been bought.
 */
function onListText(items: ShoppingItem[]): string {
  const amounts = items
    .filter((i) => i.quantity !== null)
    .map((i) => formatQuantity(i.quantity, i.unit));
  const said = amounts.length ? `${amounts.join(' and ')} on the list` : 'On the list';
  return items.every((i) => i.checked) ? `${said}, ticked off` : said;
}

/** What was chosen for a recipe: how many of its ingredients went on the list. */
export interface ChosenIngredients {
  name: string;
  added: number;
}

/**
 * The ingredients of a planned recipe, for the amounts it's planned for, or of one to add on its
 * own, each ticked to go on the shopping list: untick what's in already. Open while `target` is
 * set. Adding one on its own offers Undo.
 */
@Component({
  selector: 'app-ingredients-sheet',
  imports: [DatePipe, FormField, QuantityPipe, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!target()"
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
            @if (s.dish; as d) {
              {{ d.date | date: 'EEEE' }} {{ s.meal }}, for {{ s.servings }}.
            } @else {
              For {{ s.servings }}, as the recipe is written.
            }
            @if (!allOnList()) {
              Untick what you have.
            }
          </p>
          @if (!allOnList()) {
            <ul class="plain-list choices">
              @for (choice of model(); track $index; let i = $index) {
                @if (!choice.onList) {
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
              }
            </ul>
          }
          @if (duplicates()) {
            <h3 id="ingredients-on-list">On the list already</h3>
            <p id="ingredients-on-list-hint" class="muted">
              Tick any to add this recipe’s amount to what’s there.
            </p>
            <ul
              class="plain-list choices"
              aria-labelledby="ingredients-on-list"
              aria-describedby="ingredients-on-list-hint"
            >
              @for (choice of model(); track $index; let i = $index) {
                @if (choice.onList) {
                  <li>
                    <label>
                      <input type="checkbox" [formField]="choices[i].add" />
                      <span>
                        {{ choice.name }}
                        <span class="on-list">
                          <span class="visually-hidden">,</span>
                          {{ choice.onList }}
                        </span>
                      </span>
                      @if (choice.quantity !== null) {
                        <span class="muted">
                          <span class="visually-hidden">,</span>
                          + {{ choice.quantity | quantity: choice.unit }}
                        </span>
                      }
                    </label>
                  </li>
                }
              }
            </ul>
          }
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
    .choices label > .muted {
      margin-left: auto;
    }
    .on-list {
      display: block;
      font-weight: normal;
      font-size: 0.875rem;
      color: var(--muted);
    }
    h3 {
      margin: 0.5rem 0 0;
      font-size: 1rem;
    }
    h3 + .muted {
      margin: 0;
    }
    .picker-footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
    }
  `,
})
export class IngredientsSheet {
  /** The planned recipe's id, or a recipe's to add it on its own; null to close. */
  readonly target = input<string | null>(null);
  readonly chosen = output<ChosenIngredients>();
  readonly closed = output<void>();

  private readonly plan = inject(MealPlanStore);
  private readonly list = inject(ShoppingListService);
  private readonly recipes = inject(RecipeStore);
  private readonly undo = inject(UndoService);
  private readonly sheet = viewChild.required(Sheet);

  /** The last one shown stays while the sheet moves away. */
  private readonly shownId = linkedSignal<string | null, string | null>({
    source: this.target,
    computation: (id, previous) => id ?? previous?.value ?? null,
  });
  protected readonly shown = computed(() => {
    const id = this.shownId();
    const dish = id ? this.plan.dish(id) : undefined;
    const recipe = this.recipes.byId(dish?.recipeId ?? id ?? '');
    if (!recipe) return null;
    return {
      name: recipe.name,
      recipe,
      servings: dish?.servings ?? recipe.servings,
      dish,
      meal: dish && MEAL_LABELS[dish.meal].toLowerCase(),
    };
  });

  /**
   * Ticked as they are on the list now. For one not on it yet, all of them, but for those on the
   * list already: someone chooses whether to add to them.
   */
  protected readonly model = linkedSignal<string | null, Choice[]>({
    source: this.target,
    computation: (id, previous) => {
      const s = this.shown();
      if (!id || !s) return previous?.value ?? [];
      const adding = !s.dish || !onShoppingList(s.dish);
      const leftOut = new Set(adding ? [] : (s.dish?.leftOut ?? []));
      const notAdded = new Set(adding ? [] : (s.dish?.notAdded ?? []));
      const scale = s.servings / s.recipe.servings;
      const onList = untracked(() => this.list.onListBesides(s.dish?.id ?? null));
      // Each row a new object: Signal Forms tracks rows by identity (CLAUDE.md)
      return s.recipe.ingredients.map((ingredient) => {
        const key = normalizeName(ingredient.name);
        const there = onList.get(key);
        return {
          key,
          name: ingredient.name,
          quantity: ingredient.quantity === null ? null : ingredient.quantity * scale,
          unit: ingredient.unit,
          add: adding ? !there : !leftOut.has(key) && !notAdded.has(key),
          onList: there ? onListText(there) : null,
        };
      });
    },
  });
  protected readonly choices = form(this.model);
  protected readonly duplicates = computed(() => this.model().some((c) => c.onList));
  protected readonly allOnList = computed(() => this.model().every((c) => c.onList));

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
    // Those on the list already, not added to, can go on if what's there goes
    const unticked = (there: boolean) => [
      ...new Set(choices.filter((c) => !c.add && !!c.onList === there).map((c) => c.key)),
    ];
    const added = choices.filter((c) => c.add).length;
    if (s.dish) {
      const all = new Set(choices.map((c) => c.key)).size;
      this.plan.chooseIngredients(s.dish.id, unticked(false), all, unticked(true));
    }
    this.chosen.emit({ name: s.name, added });
    // First, so the Undo bar isn't behind it as it's announced
    this.close();
    if (s.dish || !added) return;
    const recipe = this.list.addRecipe(s.recipe, unticked(false), unticked(true));
    this.undo.show(
      {
        message: `Added ${s.name} to the shopping list.`,
        undo: () => this.list.removeRecipe(recipe),
      },
      false,
    );
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
