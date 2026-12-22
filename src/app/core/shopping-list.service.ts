import { Service, computed, inject } from '@angular/core';
import { AisleMemory } from './aisle-memory';
import { buyAmount } from './buy-amount';
import { aggregateIngredients, normalizeName } from './ingredient-utils';
import { parseIngredientLine } from './ingredient-parser';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import {
  AISLES,
  AISLE_LABELS,
  AddedRecipe,
  Aisle,
  ManualItem,
  Recipe,
  ShoppingItem,
  Unit,
} from './models';
import { ListedNeed, ShoppingNeeds, isAddedRecipe } from './shopping-needs';
import { ShoppingTicks } from './shopping-ticks';
import { StorageService } from './storage.service';

/** Items just removed, to put back. */
export interface RemovedItems {
  extras: ManualItem[];
  /** The marks that keep the rest off (ShoppingTicks.remove()). */
  marks: string[];
}

/** A number first, then a space or a metric unit stuck to it ("500g"), but not "7up". */
const AMOUNT_FIRST = /^\s*[\d½⅓⅔¼¾⅛][\d.,/½⅓⅔¼¾⅛]*(?:\s|(?:g|kg|ml|l)\b)/i;
/** Units the recipe parser turns into grams and millilitres: typed by hand, kept as written. */
const CONVERTED_UNIT = /^[\d\s.,/½⅓⅔¼¾⅛-]+(?:oz|ounces?|lbs?|pounds?|pints?)\b/i;

/**
 * "2 tins chopped tomatoes" as a name and an amount. Anything else is all name, as typed:
 * "A loaf of bread", "7up", "2 pints milk".
 */
function readItem(text: string): { name: string; quantity: number | null; unit: Unit | null } {
  const parsed =
    AMOUNT_FIRST.test(text) && !CONVERTED_UNIT.test(text) ? parseIngredientLine(text) : null;
  return parsed
    ? { name: parsed.name, quantity: parsed.quantity, unit: parsed.unit }
    : { name: text.trim(), quantity: null, unit: null };
}

/**
 * One shopping list for everything to buy: ingredients added from meals planned for this week
 * or later, from recipes on their own, and extras. What's ticked stays, at the bottom of its
 * aisle, until the week it was ticked in is over.
 */
@Service()
export class ShoppingListService {
  private readonly plan = inject(MealPlanStore);
  private readonly needs = inject(ShoppingNeeds);
  private readonly ticks = inject(ShoppingTicks);
  private readonly memory = inject(AisleMemory);

  /** Extras, and added recipes: an older version of the app shows those as an extra, by name. */
  private readonly extras = inject(LocalRecords).collection<ManualItem>('extra');

  readonly items = computed<ShoppingItem[]>(() => this.listWithout(null));

  /**
   * What's on the list already besides a planned recipe's ingredients, by `normalizeName`: what
   * adding that recipe's would add to. With null, everything on it.
   */
  onListBesides(dishId: string | null): Map<string, ShoppingItem[]> {
    const byName = new Map<string, ShoppingItem[]>();
    for (const item of this.listWithout(dishId)) {
      const key = normalizeName(item.name);
      byName.set(key, [...(byName.get(key) ?? []), item]);
    }
    return byName;
  }

  /** The list, leaving out one planned recipe's ingredients, or none. */
  private listWithout(dishId: string | null): ShoppingItem[] {
    const extras = this.extras.items().flatMap((m): ShoppingItem[] => {
      const [portion] = isAddedRecipe(m) ? [] : this.ticks.portions(m.id, 1, [m.weekStart, m.id]);
      if (!portion) return [];
      return [
        {
          id: m.id,
          name: m.name,
          // As typed: not rounded up to buy, as a recipe's amounts are
          quantity: m.quantity ?? null,
          needed: null,
          unit: m.unit ?? null,
          aisle: m.aisle,
          sources: [],
          checked: portion.at !== null,
          manual: true,
          ranges: [portion.range],
          earlier: [],
        },
      ];
    });
    // Where someone in the household has put it, over what the recipe or the guess said
    return [...this.fromRecipes(this.needs.listed(dishId)), ...extras].map((item) => ({
      ...item,
      aisle: this.memory.aisleFor(item.name) ?? item.aisle,
    }));
  }

  /**
   * Ingredients still to buy, added up across every week. Then the ticked ones, added up with
   * what was ticked along with them, so a tick leaves its row as it was and unticking takes back
   * only that. An earlier tick of something that's on the list again isn't shown.
   */
  private fromRecipes(needs: ListedNeed[]): ShoppingItem[] {
    const batches = new Map<number, ListedNeed[]>();
    // What's still to buy comes first, then the latest ticks
    for (const need of needs) {
      const at = need.at ?? Infinity;
      batches.set(at, [...(batches.get(at) ?? []), need]);
    }
    const rows = new Map<string, ShoppingItem>();
    for (const [at, batch] of [...batches].sort(([a], [b]) => b - a)) {
      for (const { from, ...item } of aggregateIngredients(batch)) {
        const ranges = from.map((need) => need.range);
        const shown = rows.get(item.id);
        if (shown) {
          shown.earlier.push(...ranges);
          continue;
        }
        rows.set(item.id, {
          ...item,
          ...buyAmount(item.quantity, item.unit),
          checked: at !== Infinity,
          manual: false,
          ranges,
          earlier: [],
        });
      }
    }
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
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

  /** The recipes added on their own that something on the list is for. */
  readonly addedRecipes = computed(() => {
    const keys = this.items().flatMap((i) => i.ranges.map((r) => r.key));
    return this.extras
      .items()
      .filter(isAddedRecipe)
      .filter((r) => keys.some((key) => key.startsWith(`${r.id}|`)));
  });

  /** Everything ticked, with earlier ticks of what's on the list again, which aren't shown. */
  private readonly ticked = computed(() =>
    this.items().flatMap((i) => [...(i.checked ? i.ranges : []), ...i.earlier]),
  );
  readonly canUntick = computed(() => this.ticked().length > 0);

  constructor() {
    // Extras saved before sync, as one list
    const manual = inject(StorageService).takeLegacy<ManualItem[]>('manual-items');
    if (manual?.length) this.extras.apply(manual.map((m) => ({ id: m.id, data: m })));
  }

  toggle(itemId: string): void {
    const item = this.items().find((i) => i.id === itemId);
    if (!item) return;
    if (item.checked) this.ticks.untick(item.ranges);
    else this.ticks.tick(item.id, item.ranges);
  }

  uncheckAll(): void {
    this.ticks.untick(this.ticked());
  }

  /** Puts an item in another aisle, now and from now on. */
  moveToAisle(item: ShoppingItem, aisle: Aisle): void {
    this.memory.remember(item.name, aisle);
  }

  /** Adds "milk", or "2 tins chopped tomatoes" with its amount, to the list. */
  addManual(text: string, aisle: Aisle): void {
    const item = this.newExtra(text, aisle);
    this.rememberAisle(item.name, aisle);
    this.extras.put(item.id, item);
  }

  /**
   * Changes an item's name and amount, from text such as "2 tins chopped tomatoes", returning
   * its id, which changes for a recipe's item: that's taken off the list and an extra put
   * in its place, so it no longer follows the recipes. Either way it stays in its aisle, ticked
   * or not. `undo` puts it back as it was.
   */
  edit(item: ShoppingItem, text: string): { id: string; undo: () => void } {
    if (item.manual) {
      const before = this.extras.get(item.id);
      if (!before) return { id: item.id, undo: () => undefined };
      const after = { ...before, ...readItem(text) };
      this.rememberAisle(after.name, item.aisle);
      this.extras.put(item.id, after);
      return { id: item.id, undo: () => this.extras.put(item.id, before) };
    }
    const extra = this.newExtra(text, item.aisle);
    this.rememberAisle(extra.name, item.aisle);
    const removed = this.remove([item]);
    this.extras.put(extra.id, extra);
    if (item.checked) this.toggle(extra.id);
    return {
      id: extra.id,
      undo: () => {
        this.extras.remove(extra.id);
        this.restore(removed);
      },
    };
  }

  private rememberAisle(name: string, aisle: Aisle): void {
    if (aisle !== 'other') this.memory.remember(name, aisle);
  }

  private newExtra(text: string, aisle: Aisle): ManualItem {
    return {
      id: `manual|${crypto.randomUUID()}`,
      weekStart: this.plan.thisWeek,
      ...readItem(text),
      aisle,
    };
  }

  /**
   * Adds a recipe's ingredients without planning it, for the servings it's written for, but for
   * those left out. Those in `notAdded` go on only if nothing else on the list has them.
   */
  addRecipe(recipe: Recipe, leftOut: string[] = [], notAdded: string[] = []): AddedRecipe {
    const added: AddedRecipe = {
      id: `recipe|${crypto.randomUUID()}`,
      weekStart: this.plan.thisWeek,
      name: recipe.name,
      aisle: 'other',
      servings: recipe.servings,
      ingredients: recipe.ingredients.filter((i) => !leftOut.includes(normalizeName(i.name))),
      notAdded,
    };
    this.extras.put(added.id, added);
    return added;
  }

  removeRecipe(added: AddedRecipe): void {
    this.extras.remove(added.id);
  }

  /**
   * Takes items off the list, giving back what's needed to put them back. An extra still
   * to buy is deleted. Anything else is marked, so a recipe's item stays off unless something
   * needs more of it later, and an extra that's been bought still counts as having been.
   */
  remove(items: ShoppingItem[]): RemovedItems {
    const extras = items.flatMap((i) =>
      i.manual && !i.checked ? (this.extras.get(i.id) ?? []) : [],
    );
    this.extras.apply(extras.map((m) => ({ id: m.id, data: null })));
    const marks = items
      .filter((i) => !i.manual || i.checked)
      .map((i) => this.ticks.remove(i.id, [...i.earlier, ...i.ranges]));
    return { extras, marks };
  }

  /** Puts removed items, or an added recipe, back as they were, ticked or not. */
  restore({ extras, marks }: RemovedItems): void {
    this.extras.apply(extras.map((m) => ({ id: m.id, data: m })));
    this.ticks.restore(marks);
  }
}
