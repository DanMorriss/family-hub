import { Service, computed, inject } from '@angular/core';
import { AisleMemory } from './aisle-memory';
import { buyAmount } from './buy-amount';
import { Contribution, aggregateIngredients } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import {
  AISLES,
  AISLE_LABELS,
  Aisle,
  MEAL_LABELS,
  MEAL_TYPES,
  MealType,
  ManualItem,
  ShoppingItem,
  onShoppingList,
} from './models';
import { RecipeStore } from './recipe-store';
import { StorageService } from './storage.service';

/** A ticked item. Each tick is its own record, so two people ticking at once don't undo each other. */
interface Tick {
  week: string;
  itemId: string;
}

const tickKey = (week: string, itemId: string) => `${week}|${itemId}`;
/** Breakfast, lunch, then dinner. */
const slot = (meal: MealType) => MEAL_TYPES.indexOf(meal);

@Service()
export class ShoppingListService {
  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly local = inject(LocalRecords);
  private readonly memory = inject(AisleMemory);

  private readonly ticks = this.local.collection<Tick>('tick');
  private readonly extras = this.local.collection<ManualItem>('extra');

  private readonly tickedThisWeek = computed(() => {
    const week = this.plan.weekStart();
    return new Set(
      this.ticks
        .items()
        .filter((t) => t.week === week)
        .map((t) => t.itemId),
    );
  });

  readonly items = computed<ShoppingItem[]>(() => {
    const week = this.plan.weekStart();
    const ticked = this.tickedThisWeek();

    const contributions: Contribution[] = this.plan.mealsForWeek().flatMap((meal) => {
      const recipe = this.recipes.byId(meal.recipeId);
      if (!recipe || !onShoppingList(meal)) return [];
      return recipe.ingredients.map((ingredient) => ({
        ingredient,
        scale: meal.servings / recipe.servings,
        source: recipe.name,
      }));
    });

    const fromRecipes = aggregateIngredients(contributions).map((item) => ({
      ...item,
      ...buyAmount(item.quantity, item.unit),
      checked: ticked.has(item.id),
      manual: false,
    }));
    const extras = this.extras
      .items()
      .filter((m) => m.weekStart === week)
      .map((m) => ({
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
    return [...fromRecipes, ...extras].map((item) => ({
      ...item,
      aisle: this.memory.aisleFor(item.name) ?? item.aisle,
    }));
  });

  /**
   * The week's planned recipes, by day and meal, with whether their ingredients are on the list,
   * for someone to add them or take them off.
   */
  readonly meals = computed(() =>
    [...this.plan.mealsForWeek()]
      .sort((a, b) => a.date.localeCompare(b.date) || slot(a.meal) - slot(b.meal))
      .flatMap((dish) => {
        const recipe = this.recipes.byId(dish.recipeId);
        if (!recipe) return [];
        const { id, date, meal } = dish;
        return [
          { id, date, meal: MEAL_LABELS[meal], name: recipe.name, onList: onShoppingList(dish) },
        ];
      }),
  );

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

  removeManual(id: string): void {
    this.extras.remove(id);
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
