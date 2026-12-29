export const UNITS = [
  'g',
  'kg',
  'ml',
  'l',
  'tsp',
  'tbsp',
  'cup',
  'clove',
  'tin',
  'pack',
  'bunch',
  'slice',
  'pinch',
] as const;
export type Unit = (typeof UNITS)[number];

/** The most pasted recipe text the AI tidy-up reads (api/tidy-recipe.ts). */
export const MAX_RECIPE_TEXT = 20_000;

export const AISLES = [
  'produce',
  'meat-fish',
  'dairy-eggs',
  'bakery',
  'pantry',
  'frozen',
  'drinks',
  'household',
  'other',
] as const;
export type Aisle = (typeof AISLES)[number];

export const AISLE_LABELS: Record<Aisle, string> = {
  produce: 'Fruit & veg',
  'meat-fish': 'Meat & fish',
  'dairy-eggs': 'Dairy & eggs',
  bakery: 'Bakery',
  pantry: 'Cupboard',
  frozen: 'Frozen',
  drinks: 'Drinks',
  household: 'Household',
  other: 'Other',
};

/**
 * The meals a day was once split into, in order. A day is now one list, but its records still say
 * one, for the order of those planned before and for older versions of the app.
 */
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner'] as const;
type MealType = (typeof MEAL_TYPES)[number];

export interface Ingredient {
  name: string;
  /** null for things like "salt to taste". */
  quantity: number | null;
  /** null means a plain count, e.g. "2 onions". */
  unit: Unit | null;
  aisle: Aisle;
}

/**
 * A recipe's or a place's picture, as its record keeps it: which one, and its size, so a page
 * can leave room for it. The picture itself is kept apart from the records, on this device
 * (PictureFiles) and in the household's store on the server (sync/picture-sync.ts). It never
 * changes: another picture has another id.
 */
export interface Picture {
  id: string;
  width: number;
  height: number;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  /** The web page it was imported from. */
  source?: string;
  picture?: Picture | null;
}

/** One recipe planned for a day; a day can have any number. */
export interface PlannedMeal {
  /** ISO date, e.g. 2026-12-07. */
  date: string;
  /** Not shown: see MEAL_TYPES. */
  meal: MealType;
  recipeId: string;
  servings: number;
  /** Its place in the day (1, 2…); none on the first recipe of a meal planned when days had three. */
  addedAt?: number;
  /**
   * Whether its ingredients are on the shopping list: false until someone adds them there. None
   * on recipes planned before that choice, which stay on the list (onShoppingList()).
   */
  onList?: boolean;
  /** Its ingredients someone has left off the list, as they have them (by normalizeName). */
  leftOut?: string[];
  /**
   * Its ingredients not added to the same on the list from elsewhere (by normalizeName). Each
   * goes on after all if nothing else on the list has it any more. (An older version of the app
   * ignores this, and adds them.)
   */
  notAdded?: string[];
}

/** Whether a planned recipe's ingredients are on the shopping list. */
export const onShoppingList = (meal: PlannedMeal) => meal.onList !== false;

/** A planned recipe with its record id, to change or remove that one. */
export interface Dish extends PlannedMeal {
  id: string;
}

/** A day's note on the plan, e.g. "Eating out" or "Use up the spinach". */
export interface DayNote {
  date: string;
  text: string;
}

/** Something added to the shopping list by hand. */
export interface ManualItem {
  id: string;
  /** The Monday of the week it was added in. */
  weekStart: string;
  name: string;
  aisle: Aisle;
  /** How many, if given ("2 tins tomatoes"); missing from items saved before amounts. */
  quantity?: number | null;
  unit?: Unit | null;
}

/**
 * A recipe added to the shopping list without planning it. It keeps its own copy of the
 * ingredients chosen, so editing the recipe later doesn't bring back what's been bought.
 */
export interface AddedRecipe extends ManualItem {
  servings: number;
  ingredients: Ingredient[];
  /** As a planned recipe's. */
  notAdded?: string[];
}

/** Part of what a recipe needs: from so many servings up to so many. */
export interface TickRange {
  /** Which planned or added recipe's ingredient, or the id of an extra. */
  key: string;
  from: number;
  to: number;
  /** What a tick from when the list was split by week would be under. */
  weekItem: [week: string, itemId: string];
}

export interface ShoppingItem {
  id: string;
  name: string;
  /** How many to buy: things sold whole are rounded up (core/buy-amount.ts). */
  quantity: number | null;
  /** What the recipes need, when it's less than `quantity`. */
  needed: number | null;
  unit: Unit | null;
  aisle: Aisle;
  sources: string[];
  checked: boolean;
  manual: boolean;
  /** What ticking it buys, of each recipe that needs it. */
  ranges: TickRange[];
  /** What was ticked before, of the same item, and isn't shown while this is. */
  earlier: TickRange[];
}

/** The longest a category's or a family member's name can be. */
export const NAME_MAX_LENGTH = 40;

/** A web page a todo points to; the label is optional. */
export interface TodoLink {
  url: string;
  label: string;
}

/** Something to do, for anyone in the family or no one in particular. */
export interface Todo {
  id: string;
  title: string;
  body: string;
  notes: string;
  links: TodoLink[];
  /** null, or a category since deleted, is Uncategorised. */
  categoryId: string | null;
  /** A family member (`Person`), or null for anyone. */
  assigneeId: string | null;
  /** Shown at the top of its category. */
  important: boolean;
  done: boolean;
  /** Its place in its category: lower comes first (core/rank.ts). */
  rank: number;
  /** ms since the epoch. Reordering doesn't count as an update. */
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  /** The bill payment (`BillPayment`) it's for: ticking one off ticks off the other. */
  billPaymentId?: string;
  /** The renewal it's for, as `${billId}|${renewal date}`: shopping around before it. */
  billRenewal?: string;
}

export interface TodoCategory {
  id: string;
  name: string;
  rank: number;
}

/** Someone in the family a todo can be given to. They don't need to sign in. */
export interface Person {
  id: string;
  name: string;
}
