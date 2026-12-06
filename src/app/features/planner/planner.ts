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
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, MEAL_TYPES, MealType } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { PHONE, mediaQuery } from '../../shared/media';
import { PageSwipe } from '../../shared/page-swipe';
import { WeekNav } from '../../shared/week-nav';
import { DayTabs } from './day-tabs';
import { MealSheet } from './meal-sheet';
import { RecipePicker, SlotTarget } from './recipe-picker';

@Component({
  selector: 'app-planner',
  imports: [DatePipe, RouterLink, WeekNav, RecipePicker, MealSheet, DayTabs, PageSwipe],
  templateUrl: './planner.html',
  styleUrl: './planner.css',
})
export class Planner {
  protected readonly plan = inject(MealPlanStore);
  protected readonly recipes = inject(RecipeStore);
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
    return this.plan.days().map((day) => meals.filter((m) => m.date === day).length);
  });

  protected onSwiped(index: number): void {
    const leaving = document.getElementById(`day-${this.selectedDay()}-panel`);
    const day = this.plan.days()[index];
    this.selectedDay.set(day);
    // The day left behind can't be reached any more, so focus can't stay in it
    if (leaving?.contains(document.activeElement)) this.focusAfterRender(`day-tab-${day}`);
  }

  /** The empty slot being filled, or the planned meal being changed, in the recipe picker. */
  protected readonly pickerTarget = signal<SlotTarget | null>(null);
  /** The planned meal whose sheet is open. */
  protected readonly mealTarget = signal<SlotTarget | null>(null);

  protected openPicker(date: string, meal: MealType): void {
    this.pickerTarget.set({ date, meal });
  }

  protected onPicked(recipeId: string): void {
    const target = this.pickerTarget();
    const recipe = this.recipes.byId(recipeId);
    if (target && recipe) {
      // A changed meal keeps the servings it had; a new one starts with the recipe's own
      const servings = this.plan.slot(target.date, target.meal)?.servings ?? recipe.servings;
      this.plan.setMeal(target.date, target.meal, recipeId, servings);
      // An "Add" button that opened the picker is gone, so focus the meal that replaced it.
      this.focusAfterRender(`slot-meal-${target.date}-${target.meal}`);
    }
    this.pickerTarget.set(null);
  }

  /** A meal to change once its sheet has closed, so only one dialog is open at a time. */
  private changing: SlotTarget | null = null;

  protected changeMeal(): void {
    this.changing = this.mealTarget();
    this.mealTarget.set(null);
  }

  protected onMealSheetClosed(): void {
    this.mealTarget.set(null);
    // Focus is back on the meal by now, and the picker will return it there when it closes
    this.pickerTarget.set(this.changing);
    this.changing = null;
  }

  protected removeMeal(): void {
    const target = this.mealTarget();
    if (!target) return;
    this.mealTarget.set(null);
    this.plan.removeMeal(target.date, target.meal);
    // The meal is gone; its slot's Add button takes its place
    this.focusAfterRender(`slot-add-${target.date}-${target.meal}`);
  }

  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }
}
