import { parseIngredientLine } from './ingredient-parser';
import { Ingredient } from './models';

/** A recipe read from a web page, for the person to check before it's saved. */
export interface ImportedRecipe {
  name: string;
  servings: number | null;
  ingredients: Ingredient[];
  steps: string[];
  source: string;
}

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function isRecipe(node: Node): boolean {
  const type = node['@type'];
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
}

/** The first Recipe anywhere in the page's JSON-LD: at the top, in an array or in a @graph. */
function findRecipe(value: unknown, depth = 0): Node | null {
  if (depth > 6) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipe(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!isNode(value)) return null;
  if (isRecipe(value)) return value;
  return findRecipe(Object.values(value), depth + 1);
}

/** Recipe sites put HTML and entities (&amp;, <strong>) in their data; this gives plain text. */
function plainText(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const text = new DOMParser().parseFromString(String(value), 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim();
}

function servingsOf(value: unknown): number | null {
  for (const item of Array.isArray(value) ? value : [value]) {
    const n = Number(plainText(item).match(/\d+/)?.[0]);
    if (n >= 1 && n <= 100) return n;
  }
  return null;
}

/** Steps may be one string, a list of strings, HowToSteps, or HowToSections of HowToSteps. */
function stepsOf(value: unknown, depth = 0): string[] {
  if (depth > 4) return [];
  if (typeof value === 'string') {
    return value
      .split(/\n+|<br\s*\/?>|<\/p>/i)
      .map(plainText)
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap((item) => stepsOf(item, depth + 1));
  if (!isNode(value)) return [];
  if (value['itemListElement']) {
    const heading = plainText(value['name']);
    const steps = stepsOf(value['itemListElement'], depth + 1);
    return heading ? [heading.endsWith(':') ? heading : `${heading}:`, ...steps] : steps;
  }
  return stepsOf(value['text'] ?? value['name'] ?? '', depth + 1);
}

/** Reads the recipe from a page's JSON-LD blocks (as /api/import-recipe returns them). */
export function readRecipe(data: unknown[], source: string): ImportedRecipe | null {
  const recipe = findRecipe(data);
  if (!recipe) return null;
  const lines = recipe['recipeIngredient'] ?? recipe['ingredients'];
  const ingredients = (Array.isArray(lines) ? lines : [])
    .map((line) => parseIngredientLine(plainText(line)))
    .filter((i): i is Ingredient => i !== null);
  const name = plainText(recipe['name']);
  if (!name && !ingredients.length) return null;
  return {
    name,
    servings: servingsOf(recipe['recipeYield']),
    ingredients,
    steps: stepsOf(recipe['recipeInstructions']),
    source,
  };
}
