import { Service, computed, inject } from '@angular/core';
import { addDays, parseIsoDate, startOfWeek } from './date-utils';
import {
  Contribution,
  aggregateIngredients,
  ingredientId,
  normalizeName,
} from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { AddedRecipe, Ingredient, ManualItem, TickRange, onShoppingList } from './models';
import { RecipeStore } from './recipe-store';
import { ShoppingTicks } from './shopping-ticks';

/**
 * How long an ingredient not added to the same from elsewhere (`notAdded`) stays off once that
 * has been and gone, in days: it was bought for both.
 */
const BOUGHT_FOR_BOTH = 28;

/** A recipe whose ingredients someone has put on the list: planned, or added on its own. */
interface Source {
  /** The planned recipe's id, or the added recipe's. */
  id: string;
  week: string;
  /** Whether it's still to shop for, or only here for what was `notAdded` to it. */
  current: boolean;
  /** Begins the keys of its needs. */
  key: string;
  name: string;
  servings: number;
  recipeServings: number;
  ingredients: Ingredient[];
  notAdded: string[];
  /** An added recipe, which an older version of the app shows, and ticks, as one extra. */
  added: boolean;
}

interface Need extends Contribution {
  from: Source;
}

/** A need, or part of one, on the list: ticked at `at`, or still to buy if that's null. */
export interface ListedNeed extends Contribution {
  range: TickRange;
  at: number | null;
}

export const isAddedRecipe = (extra: ManualItem): extra is AddedRecipe => 'ingredients' in extra;

/** A need's key, which says whose it is, so a tick covers only what it bought, and its servings. */
const needOf = (s: Source, ingredient: Ingredient): [key: string, servings: number] => [
  `${s.key}|${ingredientId(ingredient)}`,
  // "Salt to taste" is the same however many it's for
  ingredient.quantity === null ? 1 : s.servings,
];

/** What the recipes on the shopping list need, whatever week they're for. */
@Service()
export class ShoppingNeeds {
  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly ticks = inject(ShoppingTicks);
  private readonly extras = inject(LocalRecords).collection<ManualItem>('extra');

  private readonly since = addDays(this.plan.thisWeek, -BOUGHT_FOR_BOTH);

  /** Planned meals before this week have been and gone, so they aren't current. */
  private readonly sources = computed<Source[]>(() => {
    const planned = this.plan.everyDish().flatMap((dish): Source[] => {
      const recipe = this.recipes.byId(dish.recipeId);
      if (!recipe || !onShoppingList(dish) || dish.date < this.since) return [];
      const leftOut = new Set(dish.leftOut);
      return [
        {
          id: dish.id,
          week: startOfWeek(parseIsoDate(dish.date)),
          current: dish.date >= this.plan.thisWeek,
          key: `${dish.id}|${recipe.id}`,
          name: recipe.name,
          servings: dish.servings,
          recipeServings: recipe.servings,
          ingredients: recipe.ingredients.filter((i) => !leftOut.has(normalizeName(i.name))),
          notAdded: dish.notAdded ?? [],
          added: false,
        },
      ];
    });
    const added = this.extras
      .items()
      .filter(isAddedRecipe)
      .map((r): Source => ({
        id: r.id,
        week: r.weekStart,
        current: true,
        key: r.id,
        name: r.name,
        servings: r.servings,
        recipeServings: r.servings,
        ingredients: r.ingredients,
        notAdded: r.notAdded ?? [],
        added: true,
      }));
    return [...planned, ...added];
  });

  /**
   * Every need, split into what's still to buy and what's been ticked. `without` leaves out one
   * planned recipe's.
   */
  listed(without: string | null = null): ListedNeed[] {
    const sources = this.sources().filter((s) => s.id !== without);
    // What's still to buy is there however old it is; what's been bought, for four weeks
    const there = new Set([
      ...this.extras
        .items()
        .filter((m) => !isAddedRecipe(m))
        .filter((m) => m.weekStart >= this.since || this.toBuy(m.id, 1, [m.weekStart, m.id]))
        .map((m) => normalizeName(m.name)),
      ...sources.flatMap((s) =>
        s.ingredients
          .filter((i) => !s.notAdded.includes(normalizeName(i.name)))
          .filter((i) => s.week >= this.since || this.toBuy(...needOf(s, i), [s.week, s.id]))
          .map((i) => normalizeName(i.name)),
      ),
    ]);
    const byWeek = new Map<string, Need[]>();
    for (const s of sources.filter((source) => source.current)) {
      // Not added to the same from elsewhere: only if nothing else has it
      const wanted = s.ingredients.filter((i) => {
        const name = normalizeName(i.name);
        return !s.notAdded.includes(name) || (s.week >= this.since && !there.has(name));
      });
      const group = s.added ? s.id : s.week;
      byWeek.set(group, [
        ...(byWeek.get(group) ?? []),
        ...wanted.map((ingredient) => ({
          ingredient,
          scale: s.servings / s.recipeServings,
          source: s.name,
          from: s,
        })),
      ]);
    }
    // Ticks from when the list was split by week are for an item as added up over its week
    return [...byWeek.values()].flatMap((needs) =>
      aggregateIngredients(needs).flatMap((item) =>
        item.from.flatMap((need) => this.split(need, item.id)),
      ),
    );
  }

  private toBuy(...need: Parameters<ShoppingTicks['portions']>): boolean {
    return this.ticks.portions(...need).some((p) => p.at === null);
  }

  private split({ from: s, ...need }: Need, itemId: string): ListedNeed[] {
    const [key, servings] = needOf(s, need.ingredient);
    return this.ticks
      .portions(key, servings, [s.week, s.added ? s.id : itemId])
      .map(({ range, at }) => ({
        ...need,
        scale: (range.to - range.from) / (need.ingredient.quantity === null ? 1 : s.recipeServings),
        range,
        at,
      }));
  }
}
