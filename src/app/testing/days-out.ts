import { PlaceDraft, PlaceLocation, VisitDraft } from '../core/days-out-models';
import { MAP_TILES } from '../features/days-out/map-canvas';

/** One grey dot for every square of a map, so tests never ask the real server for pictures. */
export const provideTestTiles = () => ({
  provide: MAP_TILES,
  useValue: 'data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==',
});

/** A location for tests. */
export const at = (lat: number, lon: number): PlaceLocation => ({ lat, lon, address: 'Somewhere' });

/** Somewhere for tests, with nothing noted but its name, unless told otherwise. */
export const testPlace = (changes: Partial<PlaceDraft> = {}): PlaceDraft => ({
  name: 'Bolton Abbey',
  url: '',
  area: '',
  location: null,
  type: null,
  setting: null,
  facilities: [],
  timeNeeded: '',
  notes: '',
  ...changes,
});

/** A 4 star visit for tests, unless told otherwise. */
export const testVisit = (changes: Partial<VisitDraft> = {}): VisitDraft => ({
  date: '2026-08-01',
  rating: 4,
  comments: '',
  cost: null,
  goAgain: null,
  ...changes,
});

/** What Nominatim says of a place, as much of it as the app reads. */
export const nominatimPlace = (changes: Record<string, unknown> = {}) => ({
  lat: '53.5002543',
  lon: '-1.0377614',
  name: 'Yorkshire Wildlife Park',
  display_name:
    'Yorkshire Wildlife Park, Hurst Lane, Auckley, Doncaster, South Yorkshire, England, DN9 3QY, United Kingdom',
  address: {
    village: 'Auckley',
    city: 'Doncaster',
    state_district: 'South Yorkshire',
    state: 'England',
    country: 'United Kingdom',
    country_code: 'gb',
  },
  ...changes,
});
