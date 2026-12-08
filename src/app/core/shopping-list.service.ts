import { Service, computed, inject } from '@angular/core';
import { AisleMemory } from './aisle-memory';
import { buyAmount } from './buy-amount';
import { Contribution, aggregateIngredients, normalizeName } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { AISLES, AISLE_LABELS, Aisle, ManualItem, ShoppingItem, onShoppingList } from './models';
import { RecipeStore } from './recipe-store';
import { StorageService } from './storage.service';

/**
 * A ticked item, or with removed, one from a recipe taken off the week's list. Each is its own
 * record, so two people ticking at once don't undo each other. (An older version of the app
 * shows a removed item as ticked.)
 */
interface Tick {
  week: string;
  itemId: string;
  removed?: boolean;
}

/** Items just removed, to put back. */
export interface RemovedItems {
  week: string;
  extras: ManualItem[];
  /** Recipe items, with whether each was ticked. */
  fromRecipes: { id: string; checked: boolean }[];
}

const tickKey = (week: string, itemId: string) => `${week}|${itemId}`;

@Service()
export class ShoppingListService {
  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly local = inject(LocalRecords);
  private readonly memory = inject(AisleMemory);

  private readonly ticks = this.local.collection<Tick>('tick');
  private readonly extras = this.local.collection<ManualItem>('extra');

  private readonly thisWeeks = computed(() => {
    const week = this.plan.weekStart();
    return this.ticks.items().filter((t) => t.week === week);
  });
  private readonly tickedThisWeek = computed(
    () => new Set(this.thisWeeks().flatMap((t) => (t.removed ? [] : [t.itemId]))),
  );
  private readonly removedThisWeek = computed(
    () => new Set(this.thisWeeks().flatMap((t) => (t.removed ? [t.itemId] : []))),
  );

  readonly items = computed<ShoppingItem[]>(() => this.listWithout(null));

  /**
   * What's on the list already besides a planned recipe's ingredients, by `normalizeName`: what
   * adding that recipe's would add to.
   */
  onListBesides(dishId: string): Map<string, ShoppingItem[]> {
    const byName = new Map<string, ShoppingItem[]>();
    for (const item of this.listWithout(dishId)) {
      const key = normalizeName(item.name);
      byName.set(key, [...(byName.get(key) ?? []), item]);
    }
    return byName;
  }

  /** This week's list, leaving out one planned recipe's ingredients, or none. */
  private listWithout(dishId: string | null): ShoppingItem[] {
    const week = this.plan.weekStart();
    const ticked = this.tickedThisWeek();
    const removed = this.removedThisWeek();

    const contributions: Contribution[] = [];
    /** Not added to the same from elsewhere: only if nothing else has it. */
    const ifNone: Contribution[] = [];
    for (const meal of this.plan.mealsForWeek()) {
      const recipe = this.recipes.byId(meal.recipeId);
      if (!recipe || !onShoppingList(meal) || meal.id === dishId) continue;
      const leftOut = new Set(meal.leftOut);
      const notAdded = new Set(meal.notAdded);
      for (const ingredient of recipe.ingredients) {
        const key = normalizeName(ingredient.name);
        if (leftOut.has(key)) continue;
        const scale = meal.servings / recipe.servings;
        (notAdded.has(key) ? ifNone : contributions).push({
          ingredient,
          scale,
          source: recipe.name,
        });
      }
    }
    const extras = this.extras.items().filter((m) => m.weekStart === week);
    const there = new Set([
      ...contributions.map((c) => normalizeName(c.ingredient.name)),
      ...extras.map((m) => normalizeName(m.name)),
    ]);
    contributions.push(...ifNone.filter((c) => !there.has(normalizeName(c.ingredient.name))));

    const fromRecipes = aggregateIngredients(contributions)
      .filter((item) => !removed.has(item.id))
      .map((item) => ({
        ...item,
        ...buyAmount(item.quantity, item.unit),
        checked: ticked.has(item.id),
        manual: false,
      }));
    const extraItems = extras.map((m) => ({
      id: m.id,
      name: m.name,
      quantity: null,
      needed: null,
      unit: null,
      aisle: m.aisle,
      sources: [],
      checked: ticked.has(m.id),
      manual: true,
    }));
    // Where someone in the household has put it, over what the recipe or the guess said
    return [...fromRecipes, ...extraItems].map((item) => ({
      ...item,
      aisle: this.memory.aisleFor(item.name) ?? item.aisle,
    }));
  }

  /** Items by aisle, with what's ticked off sunk to the bottom, so what's left keeps shrinking. */
  readonly groups = computed(() =>
    AISLES.map((aisle) => {
      const items = this.items().filter((i) => i.aisle === aisle);
      return {
        aisle,
        label: AISLE_LABELS[aisle],
        items: [...items.filter((i) => !i.checked), ...items.filter((i) => i.checked)],
      };
    }).filter((g) => g.items.length > 0),
  );

  readonly checkedCount = computed(() => this.items().filter((i) => i.checked).length);

  constructor() {
    this.migrateLegacy(inject(StorageService));
  }

  toggle(itemId: string): void {
    const week = this.plan.weekStart();
    if (this.tickedThisWeek().has(itemId)) this.ticks.remove(tickKey(week, itemId));
    else this.ticks.put(tickKey(week, itemId), { week, itemId });
  }

  uncheckAll(): void {
    const week = this.plan.weekStart();
    this.ticks.apply(
      [...this.tickedThisWeek()].map((itemId) => ({ id: tickKey(week, itemId), data: null })),
    );
  }

  /** Puts an item in another aisle, this week and from now on. */
  moveToAisle(item: ShoppingItem, aisle: Aisle): void {
    this.memory.remember(item.name, aisle);
  }

  addManual(name: string, aisle: Aisle): void {
    if (aisle !== 'other') this.memory.remember(name, aisle);
    const item: ManualItem = {
      id: `manual|${crypto.randomUUID()}`,
      weekStart: this.plan.weekStart(),
      name: name.trim(),
      aisle,
    };
    this.extras.put(item.id, item);
  }

  /**
   * Takes items off this week's list, giving back what's needed to put them back. An extra is
   * deleted; a recipe's item stays off for the week, whatever its recipes need.
   */
  remove(items: ShoppingItem[]): RemovedItems {
    const week = this.plan.weekStart();
    const extras = items.flatMap((i) => (i.manual ? (this.extras.get(i.id) ?? []) : []));
    const fromRecipes = items
      .filter((i) => !i.manual)
      .map((i) => ({ id: i.id, checked: i.checked }));
    this.extras.apply(extras.map((m) => ({ id: m.id, data: null })));
    this.ticks.apply(
      fromRecipes.map(({ id }) => ({
        id: tickKey(week, id),
        data: { week, itemId: id, removed: true },
      })),
    );
    return { week, extras, fromRecipes };
  }

  /** Puts removed items back as they were, ticked or not. */
  restore({ week, extras, fromRecipes }: RemovedItems): void {
    this.extras.apply(extras.map((m) => ({ id: m.id, data: m })));
    this.ticks.apply(
      fromRecipes.map(({ id, checked }) => ({
        id: tickKey(week, id),
        data: checked ? { week, itemId: id } : null,
      })),
    );
  }

  /** Ticks and extras saved before sync, as a list per week and one list. */
  private migrateLegacy(storage: StorageService): void {
    const checked = storage.takeLegacy<Record<string, string[]>>('checked');
    if (checked) {
      this.ticks.apply(
        Object.entries(checked).flatMap(([week, ids]) =>
          ids.map((itemId) => ({ id: tickKey(week, itemId), data: { week, itemId } })),
        ),
      );
    }
    const manual = storage.takeLegacy<ManualItem[]>('manual-items');
    if (manual?.length) this.extras.apply(manual.map((m) => ({ id: m.id, data: m })));
  }
}
