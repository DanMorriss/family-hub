import { Service, computed, inject } from '@angular/core';
import { AisleMemory } from './aisle-memory';
import { cleanName, normalizeName, singularize } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { Aisle, ManualItem, onShoppingList } from './models';
import { splitAmount } from './read-item';
import { RecipeStore } from './recipe-store';
import { isAddedRecipe } from './shopping-needs';
import { ShoppingListService } from './shopping-list.service';

/** The most offered at once: enough to choose from, few enough to fit above a phone's keyboard. */
const MOST = 4;

/** Something that's been on the list before, offered while its name is typed. */
export interface ItemSuggestion {
  name: string;
  /** What to type for it: its name after any amount typed already ("2 tins chopped tomatoes"). */
  text: string;
  /** The aisle it was in last. */
  aisle: Aisle;
  /** Whether it's on the list now, still to buy. */
  onList: boolean;
}

interface PastItem {
  name: string;
  aisle: Aisle;
  times: number;
}

/** "Milk" and "milk", or "Red onion" and "red onions", are one; "chopped tomatoes" isn't "tomatoes". */
const keyOf = (name: string) => singularize(name.trim().toLowerCase());

/**
 * What's been on the shopping list before, to suggest while someone types: extras, bought or not,
 * the ingredients of recipes added to it, and anything whose aisle someone has set. It all syncs
 * already, so the suggestions are the whole household's.
 */
@Service()
export class ItemSuggestions {
  private readonly extras = inject(LocalRecords).collection<ManualItem>('extra');
  private readonly memory = inject(AisleMemory);
  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly list = inject(ShoppingListService);

  /** Those added most first. */
  private readonly past = computed<PastItem[]>(() => {
    const items = new Map<string, PastItem>();
    // Each later one's name and aisle replace those before, so what was typed by hand wins
    const add = (name: string, aisle: Aisle, times: number) => {
      const key = keyOf(name);
      if (key) items.set(key, { name, aisle, times: (items.get(key)?.times ?? 0) + times });
    };
    const extras = this.extras.items();
    const ingredients = [
      ...this.plan
        .everyDish()
        .filter(onShoppingList)
        .flatMap((dish) => {
          const leftOut = new Set(dish.leftOut);
          const all = this.recipes.byId(dish.recipeId)?.ingredients ?? [];
          return all.filter((i) => !leftOut.has(normalizeName(i.name)));
        }),
      ...extras.filter(isAddedRecipe).flatMap((recipe) => recipe.ingredients),
    ];
    for (const { name, aisle } of ingredients) add(cleanName(name), aisle, 1);
    for (const { name, aisle } of this.memory.all()) {
      add(cleanName(splitAmount(name)[1]), aisle, 0);
    }
    extras
      .filter((extra) => !isAddedRecipe(extra))
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .forEach((extra) => add(splitAmount(extra.name)[1], extra.aisle, 1));
    return [...items.values()]
      .map((item) => ({ ...item, aisle: this.memory.aisleFor(item.name) ?? item.aisle }))
      .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
  });

  /** By `normalizeName`, as the list adds them up. */
  private readonly toBuy = computed(
    () =>
      new Set(
        this.list
          .items()
          .filter((i) => !i.checked)
          .map((i) => normalizeName(splitAmount(i.name)[1])),
      ),
  );

  /**
   * What the text could be the start of: names beginning with it, then those with a later word
   * that does ("tomatoes" for "chopped tomatoes"). An amount typed first is kept.
   */
  matching(text: string): ItemSuggestion[] {
    const [amount, name] = splitAmount(text);
    const start = name.toLowerCase();
    if (!start) return [];
    const names = this.past().map((item) => ({ item, lower: item.name.toLowerCase() }));
    const first = names.filter(({ lower }) => lower.startsWith(start));
    const later = names.filter(
      ({ lower }) => !lower.startsWith(start) && lower.includes(` ${start}`),
    );
    return [...first, ...later].slice(0, MOST).map(({ item }) => ({
      name: item.name,
      text: amount + item.name,
      aisle: item.aisle,
      onList: this.toBuy().has(normalizeName(item.name)),
    }));
  }
}
