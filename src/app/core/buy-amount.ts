import { formatQuantity, round } from './ingredient-utils';
import { Unit } from './models';

/**
 * Things the shop sells whole: a plain count ("2 onions") and units you can't buy half of.
 * Weights, volumes, spoons, cups and pinches are measured out at home, so they aren't rounded.
 */
const BOUGHT_WHOLE: ReadonlySet<Unit | null> = new Set<Unit | null>([
  null,
  'clove',
  'tin',
  'pack',
  'bunch',
  'slice',
]);

export interface BuyAmount {
  /** How many to buy: the next whole number for things sold whole, else what's needed. */
  quantity: number | null;
  /** What the recipes need, when that's less than `quantity`; null when they're the same. */
  needed: number | null;
}

/** 1.5 onions → buy 2 (1.5 needed); 3 onions → 3; 250 g → 250 g. Never rounds down. */
export function buyAmount(quantity: number | null, unit: Unit | null): BuyAmount {
  if (quantity === null || !BOUGHT_WHOLE.has(unit)) return { quantity, needed: null };
  // Judged as shown, so 0.999 (a third stored as 0.333, tripled) is just 1, not "1 (1 needed)"
  const exact = round(quantity);
  const whole = Math.max(1, Math.ceil(exact));
  return { quantity: whole, needed: whole > exact ? exact : null };
}

/** "2 (1.5 needed)", "5 cloves (4.5 needed)", "250 g": as copied from the shopping list. */
export function formatBuyAmount(
  quantity: number | null,
  unit: Unit | null,
  needed: number | null,
): string {
  const amount = formatQuantity(quantity, unit);
  return needed === null ? amount : `${amount} (${formatQuantity(needed, null)} needed)`;
}
