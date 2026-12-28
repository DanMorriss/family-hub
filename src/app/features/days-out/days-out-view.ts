import { Service, signal } from '@angular/core';
import { NO_PLACE_FILTERS, PlaceFilters } from '../../core/days-out';
import { Point } from '../../core/days-out-models';

/** Where someone is looking for a day out. */
export interface Near extends Point {
  /** e.g. "Skipton, North Yorkshire" or "where you are". */
  label: string;
}

/**
 * What the Days out page is showing, kept while the app is open so it's the same on coming back
 * from a place. It isn't saved, as that would keep where someone has been.
 */
@Service()
export class DaysOutView {
  readonly filters = signal<PlaceFilters>(NO_PLACE_FILTERS);
  readonly near = signal<Near | null>(null);
  readonly onMap = signal(false);
}
