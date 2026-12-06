import { Service, computed, inject, signal } from '@angular/core';
import { addDays, startOfWeek, toIsoDate, weekDates } from './date-utils';
import { LocalRecords } from './local-records';
import { MealType, PlannedMeal } from './models';
import { StorageService } from './storage.service';

/** A meal's record id: one recipe per slot. */
const slotKey = (date: string, meal: MealType) => `${date}|${meal}`;

@Service()
export class MealPlanStore {
  private readonly records = inject(LocalRecords).collection<PlannedMeal>('meal');

  readonly today = toIsoDate(new Date());
  private readonly thisWeek = startOfWeek(new Date());

  readonly weekStart = signal(this.thisWeek);
  readonly days = computed(() => weekDates(this.weekStart()));
  readonly isThisWeek = computed(() => this.weekStart() === this.thisWeek);

  readonly mealsForWeek = computed(() => this.mealsIn(this.days()));

  readonly previousWeekMeals = computed(() =>
    this.mealsIn(weekDates(addDays(this.weekStart(), -7))),
  );

  constructor() {
    // The plan saved before sync, as one list
    const legacy = inject(StorageService).takeLegacy<PlannedMeal[]>('plan');
    if (legacy?.length) {
      this.records.apply(legacy.map((m) => ({ id: slotKey(m.date, m.meal), data: m })));
    }
  }

  slot(date: string, meal: MealType): PlannedMeal | undefined {
    return this.records.get(slotKey(date, meal));
  }

  setMeal(date: string, meal: MealType, recipeId: string, servings: number): void {
    this.records.put(slotKey(date, meal), { date, meal, recipeId, servings });
  }

  setServings(date: string, meal: MealType, servings: number): void {
    const planned = this.slot(date, meal);
    if (!planned || !Number.isFinite(servings) || servings < 1) return;
    this.records.put(slotKey(date, meal), { ...planned, servings });
  }

  removeMeal(date: string, meal: MealType): void {
    this.records.remove(slotKey(date, meal));
  }

  /** Takes a deleted recipe off the plan, giving back the meals it was in, for an undo. */
  removeRecipe(recipeId: string): PlannedMeal[] {
    const meals = this.records.items().filter((m) => m.recipeId === recipeId);
    this.records.apply(meals.map((m) => ({ id: slotKey(m.date, m.meal), data: null })));
    return meals;
  }

  /** Puts meals back where they were, unless something else has been planned there since. */
  restore(meals: PlannedMeal[]): void {
    this.records.apply(
      meals
        .filter((m) => !this.slot(m.date, m.meal))
        .map((m) => ({ id: slotKey(m.date, m.meal), data: m })),
    );
  }

  /** Copies last week's meals into this week's empty slots. */
  copyPreviousWeek(): void {
    this.records.apply(
      this.previousWeekMeals()
        .map((m) => ({ ...m, date: addDays(m.date, 7) }))
        .filter((m) => !this.slot(m.date, m.meal))
        .map((m) => ({ id: slotKey(m.date, m.meal), data: m })),
    );
  }

  previousWeek(): void {
    this.weekStart.update((w) => addDays(w, -7));
  }

  nextWeek(): void {
    this.weekStart.update((w) => addDays(w, 7));
  }

  goToThisWeek(): void {
    this.weekStart.set(this.thisWeek);
  }

  private mealsIn(days: string[]): PlannedMeal[] {
    const set = new Set(days);
    return this.records.items().filter((m) => set.has(m.date));
  }
}
