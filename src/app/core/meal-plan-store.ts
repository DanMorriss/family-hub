import { Service, computed, inject, signal } from '@angular/core';
import { addDays, startOfWeek, toIsoDate, weekDates } from './date-utils';
import { LocalRecords } from './local-records';
import { Dish, MealType, PlannedMeal } from './models';
import { StorageService } from './storage.service';

/**
 * A meal's first recipe is a 'meal' record with the id date|meal, as when a meal could have only
 * one. Each recipe added to it is a 'dish' record with the id date|meal|<random>: a kind older
 * versions of the app don't know, so they leave those alone rather than mistaking them for the
 * first.
 */
const slotKey = (date: string, meal: MealType) => `${date}|${meal}`;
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

  /** Every dish, grouped by date|meal: the first recipe first, then the rest in the order added. */
  private readonly bySlot = computed(() => {
    const slots = new Map<string, Dish[]>();
    for (const [id, data] of [...this.firsts.entries(), ...this.more.entries()]) {
      const key = slotKey(data.date, data.meal);
      slots.set(key, [...(slots.get(key) ?? []), { ...data, id }]);
    }
    for (const dishes of slots.values()) {
      dishes.sort((a, b) => place(a) - place(b) || a.id.localeCompare(b.id));
    }
    return slots;
  });

  readonly everyDish = computed(() => [...this.bySlot().values()].flat());

  readonly mealsForWeek = computed(() => this.mealsIn(this.days()));

  readonly previousWeekMeals = computed(() =>
    this.mealsIn(weekDates(addDays(this.weekStart(), -7))),
  );

  constructor() {
    // The plan saved before sync, as one list
    const legacy = inject(StorageService).takeLegacy<PlannedMeal[]>('plan');
    if (legacy?.length) {
      this.firsts.apply(legacy.map((m) => ({ id: slotKey(m.date, m.meal), data: m })));
    }
  }

  /** The recipes planned for a meal, in order; empty if none. */
  dishes(date: string, meal: MealType): Dish[] {
    return this.bySlot().get(slotKey(date, meal)) ?? [];
  }

  /**
   * Adds a recipe to a meal, after any already there, and gives back its id. One that's already
   * in the meal isn't added twice.
   */
  addDish(date: string, meal: MealType, recipeId: string, servings: number): string {
    const dishes = this.dishes(date, meal);
    const already = dishes.find((d) => d.recipeId === recipeId);
    if (already) return already.id;
    // Its ingredients go on the shopping list only when someone adds them there
    const added = { date, meal, recipeId, servings, onList: false };
    // After the others, if there are any
    const after = dishes.length ? { addedAt: Math.max(...dishes.map(place)) + 1 } : {};
    const first = slotKey(date, meal);
    // The first place is free if there's nothing planned, or its recipe was removed
    if (!this.firsts.get(first)) {
      this.firsts.put(first, { ...added, ...after });
      return first;
    }
    const id = `${first}|${crypto.randomUUID().slice(0, 8)}`;
    this.more.put(id, { ...added, ...after });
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

  /** Puts dishes back where they were, unless another recipe has taken that place since. */
  restore(dishes: Dish[]): void {
    this.save(
      dishes.filter((d) => !this.records(d.id).get(d.id)).map(({ id, ...data }) => ({ id, data })),
    );
  }

  /**
   * Copies last week's meals, every recipe in each, into this week's empty meals: off the
   * shopping list, as a newly planned recipe is.
   */
  copyPreviousWeek(): void {
    this.save(
      this.previousWeekMeals()
        .map((d) => ({ ...d, date: addDays(d.date, 7), onList: false }))
        .filter((d) => !this.dishes(d.date, d.meal).length)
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

/** The first recipe (no addedAt) sorts before those added to it. */
const place = (d: PlannedMeal) => d.addedAt ?? 0;
