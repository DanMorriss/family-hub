import { Signal, linkedSignal } from '@angular/core';

/**
 * The latest time a sheet opened, on its own in a list; none before the first. Loop over it with
 * `@for (opening of openings(); track opening.id)` round what's in the sheet, for a new one each
 * time it opens, kept as it was while the sheet moves away.
 */
export function sheetOpenings(open: Signal<boolean>): Signal<{ id: number }[]> {
  return linkedSignal<boolean, { id: number }[]>({
    source: open,
    computation: (isOpen, previous) => {
      const before = previous?.value ?? [];
      return isOpen ? [{ id: (before[0]?.id ?? 0) + 1 }] : before;
    },
  });
}
