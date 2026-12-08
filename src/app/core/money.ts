const POUNDS = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

/** Pence as pounds, e.g. 8450 as £84.50. */
export const formatPounds = (pence: number): string => POUNDS.format(Math.round(pence) / 100);

/** A change in pence, with its sign: +£4.20, −£1.00. */
export function formatChange(pence: number): string {
  const sign = pence > 0 ? '+' : pence < 0 ? '−' : '';
  return sign + formatPounds(Math.abs(pence));
}

/** A change with how much it is of what it was: +£112.00 (+21%); from nothing, just the change. */
export function formatChangeOf(pence: number, before: number): string {
  if (!before) return formatChange(pence);
  const percent = Math.round((pence / before) * 100);
  const sign = percent > 0 ? '+' : percent < 0 ? '−' : '';
  return `${formatChange(pence)} (${sign}${Math.abs(percent)}%)`;
}

/** Pounds as someone types them (84, 84.5, £1,084.50), or a typing mistake. */
export const POUNDS_PATTERN = /^\s*£?\s*\d{1,3}(,?\d{3})*(\.\d{1,2})?\s*$/;

/** Pounds as typed, in pence; null if it isn't an amount. */
export function parsePounds(text: string): number | null {
  if (!POUNDS_PATTERN.test(text)) return null;
  return Math.round(Number(text.replace(/[£,\s]/g, '')) * 100);
}

/** Pence as pounds for a field to edit: 8450 as 84.50, 8400 as 84. */
export function poundsForInput(pence: number): string {
  return pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2);
}
