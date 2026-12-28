import { Service, computed, inject, signal } from '@angular/core';
import { addDays, startOfWeek, toIsoDate, weekDates } from './date-utils';
import { LocalRecords } from './local-records';
import { Dish, MEAL_TYPES, PlannedMeal } from './models';
import { StorageService } from './storage.service';

/**
 * Each recipe added is a 'dish' record with the id date|dinner|<random>, so two devices adding
 * to the same day at once both keep theirs. Days were once split into breakfast, lunch and dinner,
 * each one's first recipe a 'meal' record with the id date|meal: those are still read and changed
 * where they are, and copying a week keeps each one's kind and id, so two devices copying at once
 * agree. New ones say dinner so that older versions of the app that know dishes show them.
 */
const NEW_MEAL = 'dinner';
const isFirst = (id: string) => id.split('|').length === 2;

/** The same dish a week (or any number of days) later: the id keeps its part after the date. */
const movedId = (id: string, date: string) => date + id.slice(id.indexOf('|'));

@Service()
export class MealPlanStore {
  private readonly firsts = inject(LocalRecords).collection<PlannedMeal>('meal');
  private readonly more = inject(LocalRecords).collection<PlannedMeal>('dish');

  readonly today = toIsoDate(new Date());
  readonly thisWeek = startOfWeek(new Date());

  readonly weekStart = signal(this.thisWeek);
  readonly days = computed(() => weekDates(this.weekStart()));
  readonly isThisWeek = computed(() => this.weekStart() === this.thisWeek);

  /** Every dish by date, in the order added; those planned as breakfast, lunch or dinner first. */
  private readonly byDate = computed(() => {
    const days = new Map<string, Dish[]>();
    for (const [id, data] of [...this.firsts.entries(), ...this.more.entries()]) {
      days.set(data.date, [...(days.get(data.date) ?? []), { ...data, id }]);
    }
    for (const dishes of days.values()) {
      dishes.sort(
        (a, b) => mealOrder(a) - mealOrder(b) || place(a) - place(b) || a.id.localeCompare(b.id),
      );
    }
    return days;
  });

  readonly everyDish = computed(() => [...this.byDate().values()].flat());

  readonly mealsForWeek = computed(() => this.mealsIn(this.days()));

  readonly previousWeekMeals = computed(() =>
    this.mealsIn(weekDates(addDays(this.weekStart(), -7))),
  );

  constructor() {
    // The plan saved before sync, as one list
    const legacy = inject(StorageService).takeLegacy<PlannedMeal[]>('plan');
    if (legacy?.length) {
      this.firsts.apply(legacy.map((m) => ({ id: `${m.date}|${m.meal}`, data: m })));
    }
  }

  /** The recipes planned for a day, in order; empty if none. */
  dishes(date: string): Dish[] {
    return this.byDate().get(date) ?? [];
  }

  /**
   * Adds a recipe to a day, after any already there, and gives back its id. One that's already
   * planned that day isn't added twice.
   */
  addDish(date: string, recipeId: string, servings: number): string {
    const dishes = this.dishes(date);
    const already = dishes.find((d) => d.recipeId === recipeId);
    if (already) return already.id;
    const id = `${date}|${NEW_MEAL}|${crypto.randomUUID().slice(0, 8)}`;
    const addedAt = Math.max(0, ...dishes.map(place)) + 1;
    // Its ingredients go on the shopping list only when someone adds them there
    this.more.put(id, { date, meal: NEW_MEAL, recipeId, servings, onList: false, addedAt });
    return id;
  }

  dish(id: string): Dish | undefined {
    const data = this.records(id).get(id);
    return data && { ...data, id };
  }

  /**
   * Swaps a dish's recipe, keeping its place and servings. The new recipe starts off the shopping
   * list, as one newly planned does.
   */
  changeRecipe(id: string, recipeId: string): void {
    const data = this.records(id).get(id);
    if (data) this.records(id).put(id, { ...data, recipeId, onList: false });
  }

  setServings(id: string, servings: number): void {
    const data = this.records(id).get(id);
    if (!data || !Number.isFinite(servings) || servings < 1) return;
    this.records(id).put(id, { ...data, servings });
  }

  /** Puts the dishes' ingredients on the shopping list, or takes them off. */
  setOnList(ids: string[], onList: boolean): void {
    this.save(
      ids.flatMap((id) => {
        const data = this.records(id).get(id);
        return data ? [{ id, data: { ...data, onList } }] : [];
      }),
    );
  }

  /**
   * Puts a dish's ingredients on the shopping list, all but those left out (by normalizeName),
   * and those not added to what's on it from elsewhere; leaving them all out takes it off.
   */
  chooseIngredients(id: string, leftOut: string[], all: number, notAdded: string[] = []): void {
    const data = this.records(id).get(id);
    const onList = leftOut.length < all;
    if (data) this.records(id).put(id, { ...data, onList, leftOut, notAdded });
  }

  removeDish(id: string): void {
    this.records(id).remove(id);
  }

  /** Takes a deleted recipe off the plan, giving back the dishes it was in, for an undo. */
  removeRecipe(recipeId: string): Dish[] {
    const dishes = this.everyDish().filter((d) => d.recipeId === recipeId);
    this.save(dishes.map(({ id }) => ({ id, data: null })));
    return dishes;
  }

  /** Puts dishes back where they were, leaving any that are there again already. */
  restore(dishes: Dish[]): void {
    this.save(
      dishes.filter((d) => !this.records(d.id).get(d.id)).map(({ id, ...data }) => ({ id, data })),
    );
  }

  /**
   * Copies last week's meals into this week's empty days: off the shopping list, as a newly
   * planned recipe is.
   */
  copyPreviousWeek(): void {
    this.save(
      this.previousWeekMeals()
        .map((d) => ({ ...d, date: addDays(d.date, 7), onList: false }))
        .filter((d) => !this.dishes(d.date).length)
        .map(({ id, ...data }) => ({ id: movedId(id, data.date), data })),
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

  private records(id: string) {
    return isFirst(id) ? this.firsts : this.more;
  }

  /** Changes to either kind, each kind saved as one write. */
  private save(changes: { id: string; data: PlannedMeal | null }[]): void {
    this.firsts.apply(changes.filter((c) => isFirst(c.id)));
    this.more.apply(changes.filter((c) => !isFirst(c.id)));
  }

  private mealsIn(days: string[]): Dish[] {
    const set = new Set(days);
    return this.everyDish().filter((d) => set.has(d.date));
  }
}

const mealOrder = (d: PlannedMeal) => MEAL_TYPES.indexOf(d.meal);
/** A meal's first recipe (no addedAt) sorts before those added to it. */
const place = (d: PlannedMeal) => d.addedAt ?? 0;
