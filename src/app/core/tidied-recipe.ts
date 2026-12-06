import { guessAisle } from './aisle-guess';
import { AISLES, Aisle, Ingredient, UNITS, Unit } from './models';
import { ImportedRecipe } from './recipe-schema';

const isUnit = (u: unknown): u is Unit => UNITS.some((unit) => unit === u);
const isAisle = (a: unknown): a is Aisle => AISLES.some((aisle) => aisle === a);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Reads the recipe Claude made from pasted text or a photo (api/tidy-recipe.ts) into the form's
 * shape, dropping anything that doesn't fit. Null when there's nothing to fill in.
 */
export function readTidiedRecipe(raw: unknown): ImportedRecipe | null {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const ingredients: Ingredient[] = (Array.isArray(r['ingredients']) ? r['ingredients'] : [])
    .map((i: Record<string, unknown>) => {
      const name = text(i['name']);
      const unit = isUnit(i['unit']) ? i['unit'] : null;
      const quantity = i['quantity'];
      const aisle = i['aisle'];
      return {
        name,
        quantity: typeof quantity === 'number' && quantity >= 0 ? quantity : null,
        unit,
        // Claude's "other" is a shrug the app's own guess may improve on
        aisle: isAisle(aisle) && aisle !== 'other' ? aisle : guessAisle(name, unit),
      };
    })
    .filter((i) => i.name);
  const name = text(r['name']);
  if (!name && !ingredients.length) return null;
  const servings = r['servings'];
  return {
    name,
    servings:
      typeof servings === 'number' && servings >= 1 && servings <= 100
        ? Math.round(servings)
        : null,
    ingredients,
    steps: (Array.isArray(r['steps']) ? r['steps'] : []).map(text).filter((s) => s),
    source: '',
  };
}
