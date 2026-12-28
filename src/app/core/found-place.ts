import { milesBetween } from './days-out';
import { PLACE_NAME_MAX, PlaceLocation } from './days-out-models';

/** Somewhere the place search found. */
export interface FoundPlace {
  name: string;
  /** The town and county, e.g. "Doncaster, South Yorkshire"; with the country, if not the UK. */
  area: string;
  location: PlaceLocation;
}

const TOWN_KEYS = ['city', 'town', 'village', 'hamlet', 'municipality'];
const COUNTY_KEYS = ['county', 'state_district', 'state'];

function readArea(address: Record<string, unknown>, name: string): string {
  const first = (keys: string[], not?: string) =>
    keys.map((k) => address[k]).find((v): v is string => typeof v === 'string' && v !== not);
  const town = first(TOWN_KEYS);
  const abroad = address['country_code'] !== 'gb' ? first(['country']) : undefined;
  const parts = [town, first(COUNTY_KEYS, town), abroad];
  const area = [...new Set(parts.filter((p) => p && p !== name))].join(', ');
  return area.slice(0, PLACE_NAME_MAX);
}

function readPlace(value: unknown): FoundPlace | null {
  if (value === null || typeof value !== 'object') return null;
  const { lat, lon, name, display_name, address } = value as Record<string, unknown>;
  const point = { lat: Number(lat), lon: Number(lon) };
  if (typeof display_name !== 'string' || !display_name) return null;
  if (typeof lat !== 'string' || typeof lon !== 'string') return null;
  if (!(Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180)) return null;
  const parts = address && typeof address === 'object' ? (address as Record<string, unknown>) : {};
  // A street address has no name of its own
  const street = [parts['house_number'], parts['road']].filter(Boolean).join(' ');
  const title = typeof name === 'string' && name ? name : street || display_name.split(',')[0];
  return {
    name: title.slice(0, PLACE_NAME_MAX),
    area: readArea(parts, title),
    location: { ...point, address: display_name.slice(0, 500) },
  };
}

/** The same place can be there twice, as its grounds and its entrance. */
const isSame = (a: FoundPlace, b: FoundPlace) =>
  a.name === b.name && a.area === b.area && milesBetween(a.location, b.location) < 0.75;

/** Reads what Nominatim (OpenStreetMap's place search) found, dropping anything incomplete. */
export function readFoundPlaces(data: unknown): FoundPlace[] {
  if (!Array.isArray(data)) return [];
  const places = data.map(readPlace).filter((p) => p !== null);
  return places.filter((p, i) => places.findIndex((q) => isSame(p, q)) === i);
}
