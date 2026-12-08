/**
 * Things kept in an order people choose (todos in a category, the categories themselves) each
 * carry a number, `rank`: lower comes first. Moving one gives it a number between its new
 * neighbours', so only its own record changes, and two phones re-ordering at once each keep
 * their move.
 */
export interface Ranked {
  id: string;
  rank: number;
}

/** Lowest rank first; the id settles a tie (two phones adding at once), the same everywhere. */
export const byRank = (a: Ranked, b: Ranked): number => a.rank - b.rank || (a.id < b.id ? -1 : 1);

/** A rank after all of these. */
export const nextRank = (items: readonly Ranked[]): number =>
  items.reduce((max, item) => Math.max(max, item.rank), 0) + 1;

/**
 * The new ranks for moving `id` to position `to` among `shown`, the items in the order they're
 * shown, it included. Usually just its own; once there's no number left between two
 * neighbours (after very many moves to the same place), all of them, numbered again.
 */
export function moveTo(shown: readonly Ranked[], id: string, to: number): Ranked[] {
  const others = shown.filter((item) => item.id !== id);
  const at = Math.max(0, Math.min(to, others.length));
  const before = others[at - 1]?.rank;
  const after = others[at]?.rank;
  let rank: number;
  if (before === undefined) rank = after === undefined ? 1 : after - 1;
  else rank = after === undefined ? before + 1 : (before + after) / 2;
  const fits = (before === undefined || rank > before) && (after === undefined || rank < after);
  if (fits) return [{ id, rank }];
  const order = [...others.slice(0, at).map((o) => o.id), id, ...others.slice(at).map((o) => o.id)];
  return order.map((itemId, index) => ({ id: itemId, rank: index + 1 }));
}
