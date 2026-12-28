import { Service, inject } from '@angular/core';
import { normalizeName } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { Aisle } from './models';

/** Where someone put an ingredient: the name as they saw it, and the aisle. */
interface RememberedAisle {
  name: string;
  aisle: Aisle;
}

/**
 * The aisle each ingredient is in, as someone in the household set it: moving an item on the
 * shopping list, or changing an aisle in a recipe. Kept by ingredient, so "Red onions, diced"
 * and "red onion" share one, and synced, so it holds on every device.
 */
@Service()
export class AisleMemory {
  private readonly records = inject(LocalRecords).collection<RememberedAisle>('aisle');

  /** Every ingredient someone has chosen an aisle for. */
  readonly all = this.records.items;

  /** The aisle someone chose for this ingredient, if anyone has. */
  aisleFor(name: string): Aisle | null {
    return this.records.get(normalizeName(name))?.aisle ?? null;
  }

  remember(name: string, aisle: Aisle): void {
    const key = normalizeName(name);
    if (!key || this.records.get(key)?.aisle === aisle) return;
    this.records.put(key, { name: name.trim(), aisle });
  }
}
