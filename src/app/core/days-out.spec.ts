import { TestBed } from '@angular/core/testing';
import { testPlace, testVisit } from '../testing/days-out';
import {
  NO_PLACE_FILTERS,
  PlaceFilters,
  formatMiles,
  lastCost,
  listPlaces,
  milesBetween,
} from './days-out';
import { Point } from './days-out-models';
import { DaysOutStore } from './days-out-store';

const YORK = { lat: 53.9591, lon: -1.0815 };
const LEEDS = { lat: 53.7974, lon: -1.5438 };
const at = (point: Point) => ({ ...point, address: '' });

describe('Days out', () => {
  let store: DaysOutStore;

  beforeEach(() => (store = TestBed.inject(DaysOutStore)));

  const names = (filters: Partial<PlaceFilters> = {}, near: Point | null = null) =>
    listPlaces(store.summaries(), { ...NO_PLACE_FILTERS, ...filters }, near).map(
      (s) => s.place.name,
    );

  it('averages the visits, newest first', () => {
    const { id } = store.add(testPlace());
    store.addVisit(id, testVisit({ date: '2025-05-01', rating: 5, cost: 0 }));
    store.addVisit(id, testVisit({ date: '2026-05-01', rating: 2 }));
    const [summary] = store.summaries();
    expect(summary.rating).toBe(3.5);
    expect(summary.visits.map((v) => v.date)).toEqual(['2026-05-01', '2025-05-01']);
    // The later one didn't note a cost
    expect(lastCost(summary.visits)).toBe(0);
  });

  it('lists the best rated first, then those to go to', () => {
    store.add(testPlace({ name: 'Aquarium' }));
    store.addVisit(store.add(testPlace({ name: 'Beach' })).id, testVisit({ rating: 3 }));
    store.addVisit(store.add(testPlace({ name: 'Castle' })).id, testVisit({ rating: 5 }));
    expect(names()).toEqual(['Castle', 'Beach', 'Aquarium']);
    expect(names({ status: 'been' })).toEqual(['Castle', 'Beach']);
    expect(names({ status: 'want' })).toEqual(['Aquarium']);
    expect(names({ minRating: '4' })).toEqual(['Castle']);
  });

  it('lists the nearest first, with those it has no location for last', () => {
    store.addVisit(store.add(testPlace({ name: 'Nowhere' })).id, testVisit({ rating: 5 }));
    store.add(testPlace({ name: 'In Leeds', location: at(LEEDS) }));
    store.add(testPlace({ name: 'In York', location: at(YORK) }));
    expect(names({}, YORK)).toEqual(['In York', 'In Leeds', 'Nowhere']);
    expect(names({}, LEEDS)).toEqual(['In Leeds', 'In York', 'Nowhere']);
  });

  it('measures in miles', () => {
    expect(milesBetween(YORK, LEEDS)).toBeCloseTo(22, 0);
    expect(milesBetween(YORK, YORK)).toBe(0);
    expect(formatMiles(0.4)).toBe('Less than a mile away');
    expect(formatMiles(1.2)).toBe('1 mile away');
    expect(formatMiles(21.9)).toBe('22 miles away');
  });

  it('searches names, areas, addresses, types and comments, for every word', () => {
    const { id } = store.add(
      testPlace({ name: 'Eureka', area: 'Halifax', type: 'museum', location: at(LEEDS) }),
    );
    store.addVisit(id, testVisit({ comments: 'Loved the water room' }));
    store.add(testPlace({ name: 'Shibden Park', area: 'Halifax' }));
    expect(names({ search: 'halifax' })).toEqual(['Eureka', 'Shibden Park']);
    expect(names({ search: ' HALIFAX  water ' })).toEqual(['Eureka']);
    expect(names({ search: 'museum' })).toEqual(['Eureka']);
    expect(names({ search: 'york' })).toEqual([]);
  });

  it('narrows to a type, a rainy day, or free', () => {
    const wood = store.add(testPlace({ name: 'Wood', type: 'nature', setting: 'outdoor' }));
    const farm = store.add(testPlace({ name: 'Farm', type: 'animals', setting: 'both' }));
    store.addVisit(wood.id, testVisit({ cost: 0 }));
    store.addVisit(farm.id, testVisit({ cost: 4500 }));
    expect(names({ type: 'animals' })).toEqual(['Farm']);
    expect(names({ rainyDay: true })).toEqual(['Farm']);
    expect(names({ free: true })).toEqual(['Wood']);
  });

  it('takes a place away with its visits, and puts them back', () => {
    const place = store.add(testPlace());
    store.addVisit(place.id, testVisit());
    const removed = store.remove(place);
    expect(store.summaries()).toEqual([]);
    store.restore(removed);
    expect(store.summaries()[0].visits.length).toBe(1);
  });

  it('keeps a change to a place or visit deleted meanwhile on another phone', () => {
    const place = store.add(testPlace());
    const visit = store.addVisit(place.id, testVisit());
    store.remove(place);
    store.update(place, testPlace({ name: 'Bolton Priory' }));
    store.updateVisit(visit, testVisit({ rating: 1 }));
    expect(store.summaries()[0].place.name).toBe('Bolton Priory');
    expect(store.summaries()[0].rating).toBe(1);
  });
});
