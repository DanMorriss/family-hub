import { Service, computed, inject } from '@angular/core';
import { summarise } from './days-out';
import { Place, PlaceDraft, Visit, VisitDraft } from './days-out-models';
import { LocalRecords } from './local-records';

/** A place taken away, with its visits, for Undo. */
export interface RemovedPlace {
  place: Place;
  visits: Visit[];
}

/**
 * The household's days out. Each visit is a record of its own, so two phones noting a visit at
 * once both keep theirs.
 */
@Service()
export class DaysOutStore {
  private readonly local = inject(LocalRecords);
  private readonly places = this.local.collection<Place>('place');
  private readonly visits = this.local.collection<Visit>('visit');

  /** Every place, with its visits and how they were rated. */
  readonly summaries = computed(() => summarise(this.places.items(), this.visits.items()));

  add(draft: PlaceDraft): Place {
    const now = this.local.now();
    const place: Place = { ...draft, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    this.places.put(place.id, place);
    return place;
  }

  /** Deleted meanwhile (on another phone), `original` brings it back with the changes. */
  update(original: Place, draft: PlaceDraft): void {
    const place = this.places.get(original.id) ?? original;
    this.places.put(place.id, { ...place, ...draft, updatedAt: this.local.now() });
  }

  /** Puts a place back if it's been deleted meanwhile, as when someone was noting a visit. */
  keep(place: Place): void {
    if (!this.places.get(place.id)) this.places.put(place.id, place);
  }

  remove(place: Place): RemovedPlace {
    const visits = this.visits.items().filter((v) => v.placeId === place.id);
    this.visits.apply(visits.map((v) => ({ id: v.id, data: null })));
    this.places.remove(place.id);
    return { place, visits };
  }

  restore({ place, visits }: RemovedPlace): void {
    this.places.put(place.id, place);
    this.visits.apply(visits.map((v) => ({ id: v.id, data: v })));
  }

  addVisit(placeId: string, draft: VisitDraft): Visit {
    const now = this.local.now();
    const visit = { ...draft, id: crypto.randomUUID(), placeId, createdAt: now, updatedAt: now };
    this.visits.put(visit.id, visit);
    return visit;
  }

  updateVisit(original: Visit, draft: VisitDraft): void {
    const visit = this.visits.get(original.id) ?? original;
    this.visits.put(visit.id, { ...visit, ...draft, updatedAt: this.local.now() });
  }

  removeVisit(id: string): void {
    this.visits.remove(id);
  }

  restoreVisit(visit: Visit): void {
    this.visits.put(visit.id, visit);
  }
}
