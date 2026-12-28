import { PLACE_TYPE_LABELS, Place, PlaceType, Point, Visit } from './days-out-models';

/** A place with what its visits say about it. */
export interface PlaceSummary {
  place: Place;
  /** Newest first. None: somewhere to go to. */
  visits: Visit[];
  /** The visits' average, or null before the first. */
  rating: number | null;
}

/** A summary as listed, with how far it is from where someone is looking, if known. */
export interface ListedPlace extends PlaceSummary {
  miles: number | null;
}

export interface PlaceFilters {
  search: string;
  /** '' for all. */
  status: '' | 'been' | 'want';
  type: '' | PlaceType;
  /** At least this many stars; '' for any. */
  minRating: '' | '3' | '4' | '5';
  /** Somewhere with an indoors. */
  rainyDay: boolean;
  /** Cost nothing at the last visit that noted it. */
  free: boolean;
}

export const NO_PLACE_FILTERS: PlaceFilters = {
  search: '',
  status: '',
  type: '',
  minRating: '',
  rainyDay: false,
  free: false,
};

export const isFilteringPlaces = (f: PlaceFilters): boolean =>
  !!f.search.trim() || !!f.status || !!f.type || !!f.minRating || f.rainyDay || f.free;

export function summarise(places: readonly Place[], visits: readonly Visit[]): PlaceSummary[] {
  const byPlace = new Map<string, Visit[]>();
  for (const visit of visits) {
    byPlace.set(visit.placeId, [...(byPlace.get(visit.placeId) ?? []), visit]);
  }
  return places.map((place) => {
    const own = (byPlace.get(place.id) ?? []).sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt,
    );
    const rating = own.length ? own.reduce((sum, v) => sum + v.rating, 0) / own.length : null;
    return { place, visits: own, rating };
  });
}

/** What the last visit that noted a cost came to, in pence. */
export const lastCost = (visits: readonly Visit[]): number | null =>
  visits.find((v) => v.cost !== null)?.cost ?? null;

const EARTH_RADIUS_MILES = 3958.8;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** As the crow flies (the haversine formula). */
export function milesBetween(a: Point, b: Point): number {
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatMiles(miles: number): string {
  if (miles < 1) return 'Less than a mile away';
  const whole = Math.round(miles);
  return `${whole} ${whole === 1 ? 'mile' : 'miles'} away`;
}

function matches({ place, visits, rating }: PlaceSummary, f: PlaceFilters, words: string[]) {
  if (f.status && (f.status === 'been') !== visits.length > 0) return false;
  if (f.type && place.type !== f.type) return false;
  if (f.minRating && (rating ?? 0) < Number(f.minRating)) return false;
  if (f.rainyDay && place.setting !== 'indoor' && place.setting !== 'both') return false;
  if (f.free && lastCost(visits) !== 0) return false;
  const text = [
    place.name,
    place.area,
    place.location?.address ?? '',
    place.type ? PLACE_TYPE_LABELS[place.type] : '',
    place.notes,
    ...visits.map((v) => v.comments),
  ]
    .join('\n')
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * The places that match, nearest first when looking near somewhere (those with no location
 * last); otherwise the best rated first, then those not been to yet.
 */
export function listPlaces(
  summaries: readonly PlaceSummary[],
  f: PlaceFilters,
  near: Point | null,
): ListedPlace[] {
  const words = f.search.toLowerCase().split(/\s+/).filter(Boolean);
  return summaries
    .filter((s) => matches(s, f, words))
    .map((s) => ({
      ...s,
      miles: near && s.place.location ? milesBetween(near, s.place.location) : null,
    }))
    .sort(
      (a, b) =>
        (near ? Number(a.miles === null) - Number(b.miles === null) : 0) ||
        (a.miles ?? 0) - (b.miles ?? 0) ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        a.place.name.localeCompare(b.place.name),
    );
}
