import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, MealType } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { Sheet } from '../../shared/sheet';

export interface SlotTarget {
  date: string;
  meal: MealType;
  /** One recipe in the meal, when that one is being changed. */
  dishId?: string;
}

export interface DishTarget extends SlotTarget {
  dishId: string;
}

/** Modal for choosing which recipe goes in a meal slot. Uses <dialog> for built-in focus trapping and Escape. */
@Component({
  selector: 'app-recipe-picker',
  imports: [DatePipe, RouterLink, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!target()"
      class="picker recipe-picker"
      aria-labelledby="picker-title"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <h2 id="picker-title">
          {{ adding() ? 'Add to' : 'Choose' }} {{ mealLabel() }}
          @if (target(); as t) {
            for {{ t.date | date: 'EEEE d MMM' }}
          }
        </h2>
        @if (store.recipes().length) {
          <label for="picker-search">Search recipes</label>
          <input
            #search
            id="picker-search"
            type="search"
            autocomplete="off"
            [value]="query()"
            (input)="query.set(search.value)"
            autofocus
          />
          <ul class="picker-list">
            @for (recipe of filtered(); track recipe.id) {
              <li>
                <button type="button" (click)="picked.emit(recipe.id)">
                  <span>{{ recipe.name }}</span>
                  <span class="muted">Serves {{ recipe.servings }}</span>
                </button>
              </li>
            } @empty {
              <li class="muted">No recipes match "{{ query() }}".</li>
            }
          </ul>
        } @else {
          <p>You haven't added any recipes yet.</p>
        }
        <div class="picker-footer">
          <a routerLink="/recipes/new" (click)="close()">Add a new recipe</a>
          <button type="button" class="button" (click)="close()">Cancel</button>
        </div>
      </div>
    </dialog>
  `,
})
export class RecipePicker {
  readonly target = input<SlotTarget | null>(null);
  readonly picked = output<string>();
  readonly closed = output<void>();

  protected readonly store = inject(RecipeStore);
  private readonly plan = inject(MealPlanStore);
  protected readonly query = signal('');
  private readonly sheet = viewChild.required(Sheet);

  protected readonly mealLabel = computed(() => {
    const t = this.target();
    return t ? MEAL_LABELS[t.meal].toLowerCase() : 'a meal';
  });

  /** The meal's other recipes, left out so none is in it twice. */
  private readonly inMeal = computed(() => {
    const t = this.target();
    if (!t) return [];
    return this.plan
      .dishes(t.date, t.meal)
      .filter((d) => d.id !== t.dishId)
      .map((d) => d.recipeId);
  });
  /** Adding one more recipe to a meal that has one, rather than choosing or changing it. */
  protected readonly adding = computed(() => {
    const t = this.target();
    return !!t && !t.dishId && this.plan.dishes(t.date, t.meal).length > 0;
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const inMeal = new Set(this.inMeal());
    return this.store
      .recipes()
      .filter((r) => !inMeal.has(r.id) && r.name.toLowerCase().includes(q));
  });

  constructor() {
    // A fresh search each time it opens
    effect(() => {
      if (this.target()) untracked(() => this.query.set(''));
    });
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
