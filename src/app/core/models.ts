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

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export interface Ingredient {
  name: string;
  /** null for things like "salt to taste". */
  quantity: number | null;
  /** null means a plain count, e.g. "2 onions". */
  unit: Unit | null;
  aisle: Aisle;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  /** The web page it was imported from. */
  source?: string;
}

/** One recipe planned for a meal; a meal can have several (a curry and its rice). */
export interface PlannedMeal {
  /** ISO date, e.g. 2026-12-07. */
  date: string;
  meal: MealType;
  recipeId: string;
  servings: number;
  /** Its place in the meal (1, 2…) when added after another; none on a meal's first recipe. */
  addedAt?: number;
}

/** A planned recipe with its record id, to change or remove that one. */
export interface Dish extends PlannedMeal {
  id: string;
}

/** A day's note on the plan, e.g. "Eating out" or "Use up the spinach". */
export interface DayNote {
  date: string;
  text: string;
}

export interface ManualItem {
  id: string;
  weekStart: string;
  name: string;
  aisle: Aisle;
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
}
