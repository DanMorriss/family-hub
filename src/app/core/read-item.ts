import { parseIngredientLine } from './ingredient-parser';
import { Unit } from './models';

/** A number first, then a space or a metric unit stuck to it ("500g"), but not "7up". */
const AMOUNT_FIRST = /^\s*[\d½⅓⅔¼¾⅛][\d.,/½⅓⅔¼¾⅛]*(?:\s|(?:g|kg|ml|l)\b)/i;
/** Units the recipe parser turns into grams and millilitres: typed by hand, kept as written. */
const CONVERTED_UNIT = /^[\d\s.,/½⅓⅔¼¾⅛-]+(?:oz|ounces?|lbs?|pounds?|pints?)\b/i;

/**
 * "2 tins chopped tomatoes" as a name and an amount. Anything else is all name, as typed:
 * "A loaf of bread", "7up", "2 pints milk".
 */
export function readItem(text: string): {
  name: string;
  quantity: number | null;
  unit: Unit | null;
} {
  const parsed =
    AMOUNT_FIRST.test(text) && !CONVERTED_UNIT.test(text) ? parseIngredientLine(text) : null;
  return parsed
    ? { name: parsed.name, quantity: parsed.quantity, unit: parsed.unit }
    : { name: text.trim(), quantity: null, unit: null };
}

/** The amount typed first, pints and ounces too, and what's after it: "2 pints " and "milk". */
export function splitAmount(text: string): [amount: string, name: string] {
  const typed = text.trim();
  const name = readItem(typed).name.replace(CONVERTED_UNIT, '').trim();
  return name !== typed && typed.endsWith(name)
    ? [typed.slice(0, typed.length - name.length), name]
    : ['', typed];
}
