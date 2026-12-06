import { Service, computed, inject, signal } from '@angular/core';
import { addDays, startOfWeek, toIsoDate, weekDates } from './date-utils';
import { MealType, PlannedMeal } from './models';
import { StorageService } from './storage.service';

const slotKey = (date: string, meal: MealType) => `${date}|${meal}`;

@Service()
export class MealPlanStore {
  private readonly state = inject(StorageService).persisted<PlannedMeal[]>('plan', []);

  readonly today = toIsoDate(new Date());
  private readonly thisWeek = startOfWeek(new Date());

  readonly weekStart = signal(this.thisWeek);
  readonly days = computed(() => weekDates(this.weekStart()));
  readonly isThisWeek = computed(() => this.weekStart() === this.thisWeek);

  readonly mealsForWeek = computed(() => this.mealsIn(this.days()));

  readonly previousWeekMeals = computed(() =>
    this.mealsIn(weekDates(addDays(this.weekStart(), -7))),
  );

  private readonly slots = computed(
    () => new Map(this.state.value().map((m) => [slotKey(m.date, m.meal), m])),
  );

  slot(date: string, meal: MealType): PlannedMeal | undefined {
    return this.slots().get(slotKey(date, meal));
  }

  setMeal(date: string, meal: MealType, recipeId: string, servings: number): void {
    this.state.update((all) => [
      ...all.filter((m) => !(m.date === date && m.meal === meal)),
      { date, meal, recipeId, servings },
    ]);
  }

  setServings(date: string, meal: MealType, servings: number): void {
    if (!Number.isFinite(servings) || servings < 1) return;
    this.state.update((all) =>
      all.map((m) => (m.date === date && m.meal === meal ? { ...m, servings } : m)),
    );
  }

  removeMeal(date: string, meal: MealType): void {
    this.state.update((all) => all.filter((m) => !(m.date === date && m.meal === meal)));
  }

  /** Called when a recipe is deleted, so the plan never points at a missing recipe. */
  removeRecipe(recipeId: string): void {
    this.state.update((all) => all.filter((m) => m.recipeId !== recipeId));
  }

  /** Copies last week's meals into this week's empty slots. */
  copyPreviousWeek(): void {
    const copies = this.previousWeekMeals()
      .map((m) => ({ ...m, date: addDays(m.date, 7) }))
      .filter((m) => !this.slot(m.date, m.meal));
    this.state.update((all) => [...all, ...copies]);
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
    return this.state.value().filter((m) => set.has(m.date));
  }
}
