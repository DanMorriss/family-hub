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
import { DayNotes } from '../../core/day-notes';
import { MealPlanStore } from '../../core/meal-plan-store';
import { RecipeStore } from '../../core/recipe-store';
import { Icon } from '../../shared/icon';
import { PHONE, mediaQuery } from '../../shared/media';
import { PageSwipe } from '../../shared/page-swipe';
import { SideSlide } from '../../shared/side-slide';
import { WeekNav } from '../../shared/week-nav';
import { liveMessage } from '../../shared/live-message';
import { DayTabs } from './day-tabs';
import { ChosenIngredients, IngredientsSheet } from '../../shared/ingredients-sheet';
import { MealSheet } from './meal-sheet';
import { NoteSheet } from './note-sheet';
import { DayTarget, DishTarget, RecipePicker } from './recipe-picker';

@Component({
  selector: 'app-planner',
  imports: [
    Icon,
    DatePipe,
    RouterLink,
    WeekNav,
    RecipePicker,
    MealSheet,
    NoteSheet,
    DayTabs,
    PageSwipe,
    SideSlide,
    IngredientsSheet,
  ],
  templateUrl: './planner.html',
  styleUrl: './planner.css',
})
export class Planner {
  protected readonly plan = inject(MealPlanStore);
  protected readonly recipes = inject(RecipeStore);
  protected readonly notes = inject(DayNotes);
  private readonly injector = inject(Injector);
  /** Offered while the week is empty: on each day on a phone, else on the one selected. */
  protected readonly canCopy = computed(
    () =>
      this.recipes.recipes().length > 0 &&
      this.plan.mealsForWeek().length === 0 &&
      this.plan.previousWeekMeals().length > 0,
  );

  /** Phones show one day at a time, with tabs for the days. */
  protected readonly phone = mediaQuery(PHONE);
  /** Today, when it's in the week showing; otherwise Monday. */
  protected readonly selectedDay = linkedSignal(() => {
    const days = this.plan.days();
    return days.includes(this.plan.today) ? this.plan.today : days[0];
  });
  protected readonly selectedIndex = computed(() => this.plan.days().indexOf(this.selectedDay()));
  protected readonly plannedPerDay = computed(() =>
    this.plan.days().map((day) => this.plan.dishes(day).length),
  );

  /** Its button goes, so focus moves to the day's first meal, or its Add button if it has none. */
  protected copyLastWeek(day: string): void {
    this.plan.copyPreviousWeek();
    this.live.say("Copied last week's meals.");
    this.focusAfterRender(this.plan.dishes(day).length ? `meal-${day}-0` : `add-meal-${day}`);
  }

  protected onSwiped(index: number): void {
    const leaving = document.getElementById(`day-${this.selectedDay()}-panel`);
    const day = this.plan.days()[index];
    this.selectedDay.set(day);
    // The day left behind can't be reached any more, so focus can't stay in it
    if (leaving?.contains(document.activeElement)) this.focusAfterRender(`day-tab-${day}`);
  }

  /** In the recipe picker: the day getting a meal, or with a dishId, the meal being changed. */
  protected readonly pickerTarget = signal<DayTarget | null>(null);
  /** The planned recipe whose sheet is open. */
  protected readonly mealTarget = signal<DishTarget | null>(null);
  /** The day whose note is being written. */
  protected readonly noteDay = signal<string | null>(null);

  protected onPicked(recipeId: string): void {
    const target = this.pickerTarget();
    const recipe = this.recipes.byId(recipeId);
    if (target && recipe) {
      // A changed recipe keeps the servings it had; a new one starts with the recipe's own
      const id = target.dishId ?? this.plan.addDish(target.date, recipeId, recipe.servings);
      if (target.dishId) this.plan.changeRecipe(id, recipeId);
      this.focusDish({ date: target.date, dishId: id });
    }
    this.pickerTarget.set(null);
  }

  /** The picker to open once the meal sheet has closed, so only one dialog is open at a time. */
  private changing: DishTarget | null = null;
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

  /** Focus goes back to the meal. */
  protected onIngredientsClosed(): void {
    const target = this.ingredientsFor();
    this.ingredientsFor.set(null);
    if (target) this.focusDish(target);
  }

  protected changeMeal(): void {
    this.changing = this.mealTarget();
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
    const index = this.plan.dishes(target.date).findIndex((d) => d.id === target.dishId);
    this.plan.removeDish(target.dishId);
    // The meal that took its place, or the one before, or else the day's Add button
    const left = this.plan.dishes(target.date).length;
    this.focusAfterRender(
      left ? `meal-${target.date}-${Math.min(index, left - 1)}` : `add-meal-${target.date}`,
    );
  }

  /** Focuses a meal's button, once it's there. */
  private focusDish({ date, dishId }: DishTarget): void {
    afterNextRender(
      () => {
        const index = this.plan.dishes(date).findIndex((d) => d.id === dishId);
        document.getElementById(`meal-${date}-${index}`)?.focus();
      },
      { injector: this.injector },
    );
  }

  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }
}
