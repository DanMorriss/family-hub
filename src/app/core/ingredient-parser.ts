import { guessAisle } from './aisle-guess';
import { Ingredient, Unit } from './models';

const FRACTIONS: Record<string, number> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅙': 1 / 6,
  '⅛': 1 / 8,
};

/** Unit words as recipes write them. Ounces, pounds and pints become grams and millilitres. */
const UNIT_WORDS: [RegExp, Unit, number][] = [
  [/^(g|gr|grams?|gms?)$/, 'g', 1],
  [/^(kg|kgs|kilos?|kilograms?)$/, 'kg', 1],
  [/^(ml|mls|millilit(re|er)s?)$/, 'ml', 1],
  [/^(l|lit(re|er)s?)$/, 'l', 1],
  [/^(tsps?|teaspoons?)$/, 'tsp', 1],
  [/^(tbsps?|tbs|tbls?|tablespoons?)$/, 'tbsp', 1],
  [/^cups?$/, 'cup', 1],
  [/^cloves?$/, 'clove', 1],
  [/^(tins?|cans?)$/, 'tin', 1],
  [/^(packs?|packets?|pkts?|bags?)$/, 'pack', 1],
  [/^bunch(es)?$/, 'bunch', 1],
  [/^slices?$/, 'slice', 1],
  [/^pinch(es)?$/, 'pinch', 1],
  [/^(oz|ounces?)$/, 'g', 28.35],
  [/^(lbs?|pounds?)$/, 'g', 453.6],
  [/^pints?$/, 'ml', 568],
];

/** Amounts with no unit of their own: "a knob of butter" keeps "knob" in the name. */
const MEASURE_WORDS =
  /^(handfuls?|knobs?|sprigs?|dash(es)?|splash(es)?|drizzles?|sticks?|heads?)$/i;

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?(?:\s*/\s*\d+)?(?:\s*[½⅓⅔¼¾⅕⅙⅛])?|[½⅓⅔¼¾⅕⅙⅛])`;
const QUANTITY = new RegExp(
  String.raw`^(${NUMBER}(?:\s+\d+\s*/\s*\d+)?)(?:\s*(?:-|–|to)\s*(${NUMBER}))?`,
);

function toNumber(text: string): number {
  let total = 0;
  for (const part of text.trim().split(/\s+(?=\d)/)) {
    const fraction = part.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (fraction) {
      total += Number(fraction[1]) / Number(fraction[2]);
      continue;
    }
    const vulgar = part.match(/[½⅓⅔¼¾⅕⅙⅛]$/)?.[0];
    const whole = part
      .replace(/[½⅓⅔¼¾⅕⅙⅛]$/, '')
      .replace(',', '.')
      .trim();
    total += (whole ? Number(whole) : 0) + (vulgar ? FRACTIONS[vulgar] : 0);
  }
  return total;
}

function unitOf(word: string): [Unit, number] | null {
  const plain = word.replace(/\.$/, '');
  // Old cookbooks write T for a tablespoon and t for a teaspoon
  if (plain === 'T') return ['tbsp', 1];
  if (plain === 't') return ['tsp', 1];
  const lower = plain.toLowerCase();
  const found = UNIT_WORDS.find(([pattern]) => pattern.test(lower));
  return found ? [found[1], found[2]] : null;
}

const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * Reads one line of an ingredients list: "2 x 400g tins chopped tomatoes", "1½ tbsp olive oil",
 * "3-4 garlic cloves, crushed", "salt to taste". Returns null for headings ("For the sauce:")
 * and blank lines.
 */
export function parseIngredientLine(line: string): Ingredient | null {
  let rest = line
    .replace(/^\s*(?:[-•*·◦▢▪●]|\d+[.)](?=\s))\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rest || /:$/.test(rest)) return null;
  // "600g / 1.2lb chicken" or "1 cup/250ml milk": keep the first measure
  rest = rest.replace(
    new RegExp(String.raw`^(${NUMBER}\s*[a-zA-Z]+\.?)\s*/\s*${NUMBER}\s*[a-zA-Z]+\.?(?=\s)`),
    '$1',
  );

  let quantity: number | null = null;
  let unit: Unit | null = null;

  // "2 x 400g tins ..." is two tins; "2 x 200g chicken breasts" is two of them
  const multiple = rest.match(
    new RegExp(String.raw`^(${NUMBER})\s*[x×]\s*(${NUMBER})\s*([a-zA-Z]+\.?)\s+`),
  );
  if (multiple) {
    const container = rest
      .slice(multiple[0].length)
      .match(/^(tins?|cans?|packs?|packets?|jars?)\b\s*/i);
    quantity = toNumber(multiple[1]);
    if (container) {
      unit = container[1].toLowerCase().startsWith('jar') ? null : unitOf(container[1])![0];
      rest = rest.slice(multiple[0].length + container[0].length);
      if (!unit) rest = `${rest} (jar)`;
    } else {
      rest = `${rest.slice(multiple[0].length)} (${multiple[2]}${multiple[3]})`;
    }
  } else {
    const article = rest.match(/^an?\s+(?=\S)/i);
    const amount = rest.match(QUANTITY);
    if (amount) {
      // In a range, buy enough for the larger amount
      quantity = toNumber(amount[2] ?? amount[1]);
      rest = rest.slice(amount[0].length).trim();
    } else if (article) {
      quantity = 1;
      rest = rest.slice(article[0].length);
    }
    if (quantity !== null) {
      const word = rest.match(/^([a-zA-Z]+\.?)(?:\s+|$)/);
      const found = word && unitOf(word[1]);
      if (found) {
        unit = found[0];
        quantity = tidy(quantity * found[1]);
        rest = rest.slice(word[0].length);
      } else if (word && MEASURE_WORDS.test(word[1])) {
        rest = `${rest.slice(word[0].length).replace(/^of\s+/i, '')} (${tidy(quantity)} ${word[1]})`;
        quantity = null;
      }
    }
  }

  rest = rest.replace(/^of\s+/i, '').trim();
  // "400ml can coconut milk": the container goes to the end
  const container =
    unit &&
    unit !== 'tin' &&
    unit !== 'pack' &&
    rest.match(/^(tins?|cans?|jars?|bottles?|cartons?)\s+(.+)$/i);
  if (container) rest = `${container[2]} (${container[1]})`;
  // "1 tin (400g) chopped tomatoes": the size goes to the end
  const size = rest.match(/^(\([^)]*\))\s*(.+)$/);
  if (size) rest = `${size[2]} ${size[1]}`;
  if (!rest) return null;

  // Recipes often say "garlic cloves" for "cloves of garlic"
  if (unit === null && quantity !== null) {
    const trailing = rest.match(/^(.+?)\s+(cloves?)\b(.*)$/i);
    if (trailing) {
      unit = 'clove';
      rest = `${trailing[1]}${trailing[3]}`.trim();
    }
  }

  return { name: rest, quantity, unit, aisle: guessAisle(rest, unit) };
}

/** Each line of a pasted list that reads as an ingredient. */
export function parseIngredientList(text: string): Ingredient[] {
  return text
    .split(/\r?\n/)
    .map(parseIngredientLine)
    .filter((i): i is Ingredient => i !== null);
}
