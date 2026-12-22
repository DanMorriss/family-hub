import { Aisle, Ingredient, Unit } from './models';

/** Words that describe preparation or size rather than what to buy. */
const DESCRIPTORS = new Set([
  'chopped',
  'diced',
  'minced',
  'sliced',
  'grated',
  'crushed',
  'peeled',
  'finely',
  'roughly',
  'thinly',
  'fresh',
  'freshly',
  'large',
  'medium',
  'small',
]);

const IRREGULAR_SINGULARS: Record<string, string> = {
  leaves: 'leaf',
  loaves: 'loaf',
  halves: 'half',
  knives: 'knife',
};

export function singularize(word: string): string {
  if (IRREGULAR_SINGULARS[word]) return IRREGULAR_SINGULARS[word];
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(word)) return word;
  if (/(ches|shes|xes|oes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 2 && word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/** Strips anything after a comma or in brackets: "Onions, diced (about 2)" → "Onions". */
export function cleanName(name: string): string {
  return name
    .split(',')[0]
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A key that treats "Red onions, diced" and "red onion" as the same thing. */
export function normalizeName(name: string): string {
  const words = cleanName(name)
    .toLowerCase()
    .split(' ')
    .filter((w) => w && !DESCRIPTORS.has(w));
  if (words.length === 0) return cleanName(name).toLowerCase();
  words[words.length - 1] = singularize(words[words.length - 1]);
  return words.join(' ');
}

const WEIGHT: Partial<Record<Unit, number>> = { g: 1, kg: 1000 };
/** Metric cup (250 ml), as used in UK and Australian recipes. */
const VOLUME: Partial<Record<Unit, number>> = { ml: 1, l: 1000, tsp: 5, tbsp: 15, cup: 250 };

type Dimension = 'weight' | 'volume' | `count:${string}` | 'none';

function dimensionOf(ingredient: Ingredient): Dimension {
  if (ingredient.quantity === null) return 'none';
  const unit = ingredient.unit;
  if (unit && WEIGHT[unit]) return 'weight';
  if (unit && VOLUME[unit]) return 'volume';
  return `count:${unit ?? 'item'}`;
}

function toBase(quantity: number, unit: Unit | null): number {
  return quantity * ((unit && (WEIGHT[unit] ?? VOLUME[unit])) || 1);
}

/** The id of the shopping list item an ingredient goes in, when it's on its own. */
export function ingredientId(ingredient: Ingredient): string {
  return `${normalizeName(ingredient.name)}|${dimensionOf(ingredient)}`;
}

export interface Contribution {
  ingredient: Ingredient;
  /** Planned servings ÷ recipe servings. */
  scale: number;
  source: string;
}

/** An ingredient on the shopping list: every recipe's need for it, added together. */
export interface AggregatedItem<C extends Contribution = Contribution> extends Ingredient {
  id: string;
  /** The recipes it's for. */
  sources: string[];
  /** What was added together to make it. */
  from: C[];
}

interface Bucket<C> {
  base: number;
  units: Set<Unit | null>;
  names: string[];
  aisle: Aisle;
  from: C[];
}

/**
 * Combines ingredients from many recipes into one list.
 * Same ingredient + compatible units are summed (g with kg, tsp with ml, …).
 * Weight and volume can't be converted without knowing density, so they stay separate lines.
 */
export function aggregateIngredients<C extends Contribution>(
  contributions: C[],
): AggregatedItem<C>[] {
  const byName = new Map<string, Map<Dimension, Bucket<C>>>();

  for (const contribution of contributions) {
    const { ingredient, scale } = contribution;
    if (!ingredient.name.trim()) continue;
    const key = normalizeName(ingredient.name);
    const dim = dimensionOf(ingredient);
    const dims = byName.get(key) ?? new Map<Dimension, Bucket<C>>();
    byName.set(key, dims);
    const bucket: Bucket<C> = dims.get(dim) ?? {
      base: 0,
      units: new Set(),
      names: [],
      aisle: ingredient.aisle,
      from: [],
    };
    dims.set(dim, bucket);

    if (ingredient.quantity !== null) {
      bucket.base += toBase(ingredient.quantity * scale, ingredient.unit);
    }
    bucket.units.add(ingredient.unit);
    bucket.names.push(cleanName(ingredient.name));
    bucket.from.push(contribution);
    if (bucket.aisle === 'other') bucket.aisle = ingredient.aisle;
  }

  const items: AggregatedItem<C>[] = [];
  for (const [key, dims] of byName) {
    // "Salt to taste" adds nothing once another recipe already needs a measured amount of salt.
    if (dims.size > 1 && dims.has('none')) {
      const none = dims.get('none')!;
      dims.delete('none');
      const first = dims.values().next().value!;
      first.from.push(...none.from);
    }
    for (const [dim, bucket] of dims) {
      const { quantity, unit } = displayAmount(dim, bucket);
      items.push({
        id: `${key}|${dim}`,
        name: pickDisplayName(bucket.names, quantity),
        quantity,
        unit,
        aisle: bucket.aisle,
        sources: [...new Set(bucket.from.map((c) => c.source))],
        from: bucket.from,
      });
    }
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

function displayAmount(
  dim: Dimension,
  bucket: Bucket<unknown>,
): { quantity: number | null; unit: Unit | null } {
  if (dim === 'none') return { quantity: null, unit: null };
  if (dim.startsWith('count:')) {
    const unit = dim.slice('count:'.length);
    return { quantity: round(bucket.base), unit: unit === 'item' ? null : (unit as Unit) };
  }
  // If every recipe used the same unit, keep it ("3 tbsp" reads better than "45 ml").
  // (Except plain g/ml once they pass 1000, which read better as kg/l.)
  const [onlyUnit] = bucket.units;
  if (
    bucket.units.size === 1 &&
    onlyUnit &&
    !(['g', 'ml'].includes(onlyUnit) && bucket.base >= 1000)
  ) {
    return { quantity: round(bucket.base / toBase(1, onlyUnit)), unit: onlyUnit };
  }
  if (dim === 'weight') {
    return bucket.base >= 1000
      ? { quantity: round(bucket.base / 1000), unit: 'kg' }
      : { quantity: round(bucket.base), unit: 'g' };
  }
  return bucket.base >= 1000
    ? { quantity: round(bucket.base / 1000), unit: 'l' }
    : { quantity: round(bucket.base), unit: 'ml' };
}

/** Prefer "onions" for 3 and "onion" for 1, using whichever spellings the recipes used. */
function pickDisplayName(names: string[], quantity: number | null): string {
  const plural = names.find((n) => normalizeName(n) !== n.toLowerCase());
  const singular = names.find((n) => normalizeName(n) === n.toLowerCase());
  const preferred = quantity !== null && quantity > 1 ? plural : singular;
  return preferred ?? names[0];
}

/** To 2 decimal places, as amounts are shown. */
export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

const UNIT_PLURALS: Partial<Record<Unit, string>> = {
  cup: 'cups',
  clove: 'cloves',
  tin: 'tins',
  pack: 'packs',
  bunch: 'bunches',
  slice: 'slices',
  pinch: 'pinches',
};

export function formatQuantity(quantity: number | null, unit: Unit | null): string {
  if (quantity === null) return '';
  const amount = String(round(quantity));
  if (!unit) return amount;
  const label = quantity !== 1 ? (UNIT_PLURALS[unit] ?? unit) : unit;
  return `${amount} ${label}`;
}
