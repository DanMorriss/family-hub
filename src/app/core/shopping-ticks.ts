import { Service, computed, inject } from '@angular/core';
import { startOfWeek } from './date-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { TickRange } from './models';
import { StorageService } from './storage.service';

/**
 * A ticked row, or with `removed`, one taken off the list. Each is its own record, so two people
 * ticking at once don't undo each other.
 */
interface Tick {
  itemId: string;
  /** When, in ms since the epoch. */
  at: number;
  /** For each need it bought, the servings bought so far, counting those of earlier ticks. */
  covers: Record<string, number>;
  removed?: boolean;
}

/** A tick from when the list was split by week: for all of an item that week. */
interface WeekTick {
  week: string;
  itemId: string;
  removed?: boolean;
}

interface Bought {
  tickId: string;
  at: number;
  upTo: number;
  recent: boolean;
  removed: boolean;
}

/** A stretch of a need: still to buy (`at` is null), or bought by a tick. */
export interface Portion {
  range: TickRange;
  at: number | null;
}

const weekTickId = (week: string, itemId: string) => `${week}|${itemId}`;

/** The most of each need the ranges reach. */
function covers(ranges: TickRange[]): Record<string, number> {
  const upTo: Record<string, number> = {};
  for (const { key, to } of ranges) upTo[key] = Math.max(upTo[key] ?? 0, to);
  return upTo;
}

/** What's been ticked off the shopping list, and how much of each need that bought. */
@Service()
export class ShoppingTicks {
  private readonly plan = inject(MealPlanStore);
  private readonly local = inject(LocalRecords);
  private readonly records = this.local.collection<Tick | WeekTick>('tick');

  /** What's been bought of each need, oldest first. */
  private readonly byNeed = computed(() => {
    const needs = new Map<string, Bought[]>();
    for (const [tickId, tick] of this.records.entries()) {
      if (!('covers' in tick)) continue;
      const recent = startOfWeek(new Date(tick.at)) >= this.plan.thisWeek;
      for (const [key, upTo] of Object.entries(tick.covers)) {
        needs.set(key, [
          ...(needs.get(key) ?? []),
          { tickId, at: tick.at, upTo, recent, removed: !!tick.removed },
        ]);
      }
    }
    needs.forEach((bought) => bought.sort((a, b) => a.at - b.at));
    return needs;
  });

  constructor() {
    // Ticks saved before sync, as a list per week
    const checked = inject(StorageService).takeLegacy<Record<string, string[]>>('checked');
    if (!checked) return;
    this.records.apply(
      Object.entries(checked).flatMap(([week, ids]) =>
        ids.map((itemId) => ({ id: weekTickId(week, itemId), data: { week, itemId } })),
      ),
    );
  }

  /**
   * Splits a need into what's still to buy and what was ticked this week. What was ticked in an
   * earlier week, or removed, is left out. `weekItem` is the week and item id an old tick would
   * be under.
   */
  portions(key: string, servings: number, weekItem: [week: string, itemId: string]): Portion[] {
    const portions: Portion[] = [];
    const bought = this.bought(key, weekItem);
    let from = Math.max(0, ...bought.filter((b) => b.removed).map((b) => b.upTo));
    for (const { at, upTo, recent } of bought.filter((b) => !b.removed)) {
      const to = Math.min(upTo, servings);
      if (to <= from) continue;
      if (recent) portions.push({ range: { key, from, to, weekItem }, at });
      from = to;
    }
    if (from < servings) {
      portions.push({ range: { key, from, to: servings, weekItem }, at: null });
    }
    return portions;
  }

  tick(itemId: string, ranges: TickRange[]): void {
    const at = this.local.now();
    this.records.put(`${itemId}|${at}`, { itemId, at, covers: covers(ranges) });
  }

  /** Takes a row off the list, ticked or not, giving back what to restore() to undo it. */
  remove(itemId: string, ranges: TickRange[]): string {
    const at = this.local.now();
    const id = `${itemId}|${at}|removed`;
    this.records.put(id, { itemId, at, covers: covers(ranges), removed: true });
    return id;
  }

  /** Puts removed rows back, ticked if they were. */
  restore(ids: string[]): void {
    this.records.apply(ids.map((id) => ({ id, data: null })));
  }

  untick(ranges: TickRange[]): void {
    const ids = ranges.flatMap(({ key, from, weekItem }) =>
      this.bought(key, weekItem)
        .filter((b) => !b.removed && b.upTo > from)
        .map((b) => b.tickId),
    );
    this.records.apply([...new Set(ids)].map((id) => ({ id, data: null })));
  }

  private bought(key: string, [week, itemId]: [string, string]): Bought[] {
    const bought = this.byNeed().get(key) ?? [];
    const tickId = weekTickId(week, itemId);
    const old = this.records.get(tickId);
    if (!old) return bought;
    const recent = week >= this.plan.thisWeek;
    return [{ tickId, at: 0, upTo: Infinity, recent, removed: !!old.removed }, ...bought];
  }
}
