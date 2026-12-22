import { DatePipe } from '@angular/common';
import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { addDays } from '../../core/date-utils';
import { DayNotes } from '../../core/day-notes';
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, MEAL_TYPES, MealType } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { PHONE, mediaQuery } from '../../shared/media';
import { PageSwipe } from '../../shared/page-swipe';
import { WeekNav } from '../../shared/week-nav';
import { liveMessage } from '../../shared/live-message';
import { DayTabs } from './day-tabs';
import { ChosenIngredients, IngredientsSheet } from '../../shared/ingredients-sheet';
import { MealSheet } from './meal-sheet';
import { NoteSheet } from './note-sheet';
import { DishTarget, RecipePicker, SlotTarget } from './recipe-picker';

@Component({
  selector: 'app-planner',
  imports: [
    DatePipe,
    RouterLink,
    WeekNav,
    RecipePicker,
    MealSheet,
    NoteSheet,
    DayTabs,
    PageSwipe,
    IngredientsSheet,
  ],
  templateUrl: './planner.html',
  styleUrl: './planner.css',
})
export class Planner {
  protected readonly plan = inject(MealPlanStore);
  protected readonly recipes = inject(RecipeStore);
  protected readonly notes = inject(DayNotes);
  protected readonly mealTypes = MEAL_TYPES;
  protected readonly mealLabels = MEAL_LABELS;
  private readonly injector = inject(Injector);
  protected readonly weekEnd = computed(() => addDays(this.plan.weekStart(), 6));

  /** Phones show one day at a time, with tabs for the days. */
  protected readonly phone = mediaQuery(PHONE);
  /** Today, when it's in the week showing; otherwise Monday. */
  protected readonly selectedDay = linkedSignal(() => {
    const days = this.plan.days();
    return days.includes(this.plan.today) ? this.plan.today : days[0];
  });
  protected readonly selectedIndex = computed(() => this.plan.days().indexOf(this.selectedDay()));
  protected readonly plannedPerDay = computed(() => {
    const meals = this.plan.mealsForWeek();
    // Meals, not recipes: a curry and its rice are one dinner
    return this.plan
      .days()
      .map((day) => new Set(meals.filter((m) => m.date === day).map((m) => m.meal)).size);
  });

  protected onSwiped(index: number): void {
    const leaving = document.getElementById(`day-${this.selectedDay()}-panel`);
    const day = this.plan.days()[index];
    this.selectedDay.set(day);
    // The day left behind can't be reached any more, so focus can't stay in it
    if (leaving?.contains(document.activeElement)) this.focusAfterRender(`day-tab-${day}`);
  }

  /**
   * In the recipe picker: the meal getting a recipe (its first, or one more), or with a dishId,
   * the recipe being changed.
   */
  protected readonly pickerTarget = signal<SlotTarget | null>(null);
  /** The planned recipe whose sheet is open. */
  protected readonly mealTarget = signal<DishTarget | null>(null);
  /** The day whose note is being written. */
  protected readonly noteDay = signal<string | null>(null);

  protected openPicker(date: string, meal: MealType): void {
    this.pickerTarget.set({ date, meal });
  }

  protected onPicked(recipeId: string): void {
    const target = this.pickerTarget();
    const recipe = this.recipes.byId(recipeId);
    if (target && recipe) {
      // A changed recipe keeps the servings it had; a new one starts with the recipe's own
      const id =
        target.dishId ?? this.plan.addDish(target.date, target.meal, recipeId, recipe.servings);
      if (target.dishId) this.plan.changeRecipe(id, recipeId);
      // An "Add" button that opened the picker is gone, so focus the recipe that replaced it.
      this.focusDish({ ...target, dishId: id });
    }
    this.pickerTarget.set(null);
  }

  /** The picker to open once the meal sheet has closed, so only one dialog is open at a time. */
  private changing: SlotTarget | null = null;
  /** Likewise, the recipe whose ingredients to choose. */
  private choosing: DishTarget | null = null;
  /** The planned recipe whose ingredients are being chosen for the shopping list. */
  protected readonly ingredientsFor = signal<DishTarget | null>(null);
  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;

  protected chooseIngredients(): void {
    this.choosing = this.mealTarget();
    this.mealTarget.set(null);
  }

  protected chosen({ name, added }: ChosenIngredients): void {
    this.live.say(
      added
        ? `Added ${added} ${added === 1 ? 'item' : 'items'} for ${name} to the shopping list.`
        : `Left ${name}’s ingredients off the shopping list.`,
    );
  }

  /** Focus goes back to the recipe in its meal. */
  protected onIngredientsClosed(): void {
    const target = this.ingredientsFor();
    this.ingredientsFor.set(null);
    if (target) this.focusDish(target);
  }

  protected changeMeal(): void {
    this.changing = this.mealTarget();
    this.mealTarget.set(null);
  }

  /** Another recipe for the same meal, such as rice with a curry. */
  protected addAnother(): void {
    const target = this.mealTarget();
    this.changing = target && { date: target.date, meal: target.meal };
    this.mealTarget.set(null);
  }

  protected onMealSheetClosed(): void {
    this.mealTarget.set(null);
    // Focus is back on the meal by now, and the picker will return it there when it closes
    this.pickerTarget.set(this.changing);
    this.ingredientsFor.set(this.choosing);
    this.changing = null;
    this.choosing = null;
  }

  /** Focus goes back to the day's note (a tap on an iPhone doesn't focus it, so the sheet can't). */
  protected onNoteClosed(): void {
    const day = this.noteDay();
    this.noteDay.set(null);
    if (day) this.focusAfterRender(`note-${day}`);
  }

  protected removeMeal(): void {
    const target = this.mealTarget();
    if (!target) return;
    this.mealTarget.set(null);
    const index = this.plan
      .dishes(target.date, target.meal)
      .findIndex((d) => d.id === target.dishId);
    this.plan.removeDish(target.dishId);
    // The recipe that took its place in the meal, or else the Add button that takes the meal's
    const left = this.plan.dishes(target.date, target.meal).length;
    if (left) this.focusAfterRender(this.dishButton(target, Math.min(index, left - 1)));
    else this.focusAfterRender(`slot-add-${target.date}-${target.meal}`);
  }

  /** The id of a meal's nth recipe button. */
  private dishButton({ date, meal }: SlotTarget, index: number): string {
    return `slot-meal-${date}-${meal}${index > 0 ? `-${index}` : ''}`;
  }

  /** Focuses a recipe's button in its meal, once it's there. */
  private focusDish({ date, meal, dishId }: DishTarget): void {
    afterNextRender(
      () => {
        const index = this.plan.dishes(date, meal).findIndex((d) => d.id === dishId);
        document.getElementById(this.dishButton({ date, meal }, index))?.focus();
      },
      { injector: this.injector },
    );
  }

  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }
}
