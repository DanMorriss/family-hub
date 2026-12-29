import { Picture } from './models';

export const PLACE_TYPES = [
  'animals',
  'museum',
  'history',
  'beach',
  'nature',
  'playground',
  'theme-park',
  'soft-play',
  'swimming',
  'show',
  'food',
  'other',
] as const;
export type PlaceType = (typeof PLACE_TYPES)[number];

export const PLACE_TYPE_LABELS: Record<PlaceType, string> = {
  animals: 'Animals & farms',
  museum: 'Museum or gallery',
  history: 'Castle or historic place',
  beach: 'Beach & seaside',
  nature: 'Walk & nature',
  playground: 'Park or playground',
  'theme-park': 'Theme park',
  'soft-play': 'Soft play & activities',
  swimming: 'Swimming & water',
  show: 'Show or cinema',
  food: 'Food & drink',
  other: 'Other',
};

export type PlaceSetting = 'indoor' | 'outdoor' | 'both';
export const SETTING_LABELS: Record<PlaceSetting, string> = {
  indoor: 'Indoors',
  outdoor: 'Outdoors',
  both: 'Indoors and outdoors',
};

export const FACILITIES = ['parking', 'toilets', 'food', 'pushchair', 'dogs'] as const;
export type Facility = (typeof FACILITIES)[number];
export const FACILITY_LABELS: Record<Facility, string> = {
  parking: 'Parking',
  toilets: 'Toilets',
  food: 'Food to buy',
  pushchair: 'Pushchair friendly',
  dogs: 'Dogs welcome',
};

export type GoAgain = 'yes' | 'maybe' | 'no';
export const GO_AGAIN_LABELS: Record<GoAgain, string> = {
  yes: 'Would go again',
  maybe: 'Might go again',
  no: "Wouldn't go again",
};

/** The longest a place's name, area or time needed can be, and its notes or a visit's comments. */
export const PLACE_NAME_MAX = 120;
export const PLACE_TEXT_MAX = 4000;

/** A point on the map, in degrees. */
export interface Point {
  lat: number;
  lon: number;
}

/** Where a place is, as the place search found it or where someone put its pin. */
export interface PlaceLocation extends Point {
  address: string;
}

/** Somewhere to go for the day, been to or not: it's been to once it has a visit. */
export interface Place {
  id: string;
  name: string;
  /** Its web page, or ''. */
  url: string;
  /** The town or county, in the household's own words, or ''. */
  area: string;
  location: PlaceLocation | null;
  type: PlaceType | null;
  setting: PlaceSetting | null;
  /** Only what it's known to have: one missing may not have been noted. */
  facilities: Facility[];
  /** How long to allow, e.g. "Half a day". */
  timeNeeded: string;
  notes: string;
  /** Missing from places saved before pictures. */
  picture?: Picture | null;
  /** ms since the epoch. */
  createdAt: number;
  updatedAt: number;
}

/** One trip to a place, and how it was. */
export interface Visit {
  id: string;
  placeId: string;
  /** yyyy-mm-dd. */
  date: string;
  /** 1 to 5 stars, from the family as a whole. */
  rating: number;
  comments: string;
  /** What the day cost, in pence: 0 if it was free, null if not noted. */
  cost: number | null;
  goAgain: GoAgain | null;
  createdAt: number;
  updatedAt: number;
}

/** What someone writes or chooses; the store keeps the rest. */
export type PlaceDraft = Omit<Place, 'id' | 'createdAt' | 'updatedAt'>;
export type VisitDraft = Omit<Visit, 'id' | 'placeId' | 'createdAt' | 'updatedAt'>;
