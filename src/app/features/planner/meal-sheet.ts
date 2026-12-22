import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, PlannedMeal, Recipe, onShoppingList } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { Sheet } from '../../shared/sheet';
import { DishTarget } from './recipe-picker';

const MAX_SERVINGS = 50;

interface Shown extends DishTarget {
  planned: PlannedMeal;
  recipe: Recipe | undefined;
}

/**
 * What can be done with a planned recipe: see it, change its servings, add its ingredients to the
 * shopping list or take them off, swap or remove it, or add another to the same meal.
 */
@Component({
  selector: 'app-meal-sheet',
  imports: [DatePipe, RouterLink, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!target() && !!current()"
      class="picker meal-sheet"
      aria-labelledby="meal-sheet-title"
      aria-describedby="meal-sheet-when"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        @if (shown(); as t) {
          <p class="meal-sheet-when" id="meal-sheet-when">
            {{ mealLabels[t.meal] }}, {{ t.date | date: 'EEEE d MMM' }}
          </p>
          <h2 id="meal-sheet-title">{{ t.recipe?.name ?? 'Deleted recipe' }}</h2>
          @if (t.recipe; as r) {
            <a class="meal-sheet-view" [routerLink]="['/recipes', r.id]" (click)="close()">
              View recipe
            </a>
          }
          <div class="stepper">
            <label for="meal-servings">Servings</label>
            <button
              type="button"
              class="button"
              aria-label="Fewer servings"
              [attr.aria-disabled]="servings() <= 1"
              (click)="step(-1)"
            >
              <span aria-hidden="true">−</span>
            </button>
            <input
              #servingsInput
              id="meal-servings"
              type="number"
              min="1"
              [max]="maxServings"
              inputmode="numeric"
              [value]="servings()"
              (change)="setServings(servingsInput.valueAsNumber, servingsInput)"
            />
            <button
              type="button"
              class="button"
              aria-label="More servings"
              [attr.aria-disabled]="servings() >= maxServings"
              (click)="step(1)"
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
          <p class="visually-hidden" aria-live="polite">{{ announcement() }}</p>
          @if (t.recipe && t.date >= plan.thisWeek) {
            <div class="meal-sheet-list">
              @if (onList()) {
                <p class="meal-sheet-on-list">
                  <span aria-hidden="true">✓</span> Its ingredients are on the shopping list
                </p>
                <button type="button" class="button" (click)="chooseIngredients.emit()">
                  Change ingredients
                </button>
                <button type="button" class="button" (click)="takeOff()">Take off the list</button>
              } @else {
                <button
                  type="button"
                  class="button meal-sheet-wide"
                  (click)="chooseIngredients.emit()"
                >
                  Add ingredients to the shopping list
                </button>
              }
            </div>
          }
          <div class="meal-sheet-actions">
            <button type="button" class="button" (click)="change.emit()">Change recipe</button>
            <button type="button" class="button danger" (click)="remove.emit()">Remove</button>
            <button type="button" class="button meal-sheet-wide" (click)="addAnother.emit()">
              <span aria-hidden="true">+</span> Add another recipe to this meal
            </button>
          </div>
          <button type="button" class="button primary meal-sheet-done" (click)="close()">
            Done
          </button>
        }
      </div>
    </dialog>
  `,
  styleUrl: './meal-sheet.css',
})
export class MealSheet {
  readonly target = input<DishTarget | null>(null);
  readonly change = output<void>();
  readonly addAnother = output<void>();
  /** Opens the ingredients, to choose which go on the shopping list. */
  readonly chooseIngredients = output<void>();
  readonly remove = output<void>();
  readonly closed = output<void>();

  protected readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly sheet = viewChild.required(Sheet);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly mealLabels = MEAL_LABELS;
  protected readonly maxServings = MAX_SERVINGS;

  /** Gone if another device removes it while the sheet is open, which then closes. */
  protected readonly current = computed(() => {
    const t = this.target();
    const planned = t && this.plan.dish(t.dishId);
    return t && planned ? { ...t, planned, recipe: this.recipes.byId(planned.recipeId) } : null;
  });
  /** The last meal shown stays put while the sheet moves away, even once it's removed. */
  protected readonly shown = linkedSignal<Shown | null, Shown | null>({
    source: this.current,
    computation: (current, previous) => current ?? previous?.value ?? null,
  });
  protected readonly servings = computed(() => this.shown()?.planned.servings ?? 1);
  protected readonly onList = computed(() => {
    const planned = this.shown()?.planned;
    return !!planned && onShoppingList(planned);
  });
  /** Said after the stepper's buttons, which don't say the new number themselves. */
  protected readonly announcement = signal('');

  constructor() {
    effect(() => {
      if (this.target()) untracked(() => this.announcement.set(''));
    });
  }

  protected step(by: number): void {
    const next = this.servings() + by;
    if (next < 1 || next > MAX_SERVINGS) return;
    this.setServings(next);
    this.announcement.set(`Serves ${next}`);
  }

  protected setServings(value: number, field?: HTMLInputElement): void {
    const t = this.target();
    if (!t) return;
    if (Number.isInteger(value) && value >= 1 && value <= MAX_SERVINGS) {
      this.plan.setServings(t.dishId, value);
    } else if (field) {
      // Out of range or not a number: the field goes back to what's saved
      field.value = String(this.servings());
    }
  }

  /** Its button goes, so focus moves to the one that takes its place. */
  protected takeOff(): void {
    const t = this.target();
    if (!t) return;
    this.plan.setOnList([t.dishId], false);
    this.announcement.set('Took its ingredients off the shopping list');
    afterNextRender(
      () => this.host.querySelector<HTMLElement>('.meal-sheet-list .button')?.focus(),
      { injector: this.injector },
    );
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
