import { maxLength, pattern, required, schema, validate } from '@angular/forms/signals';
import {
  FACILITIES,
  Facility,
  GoAgain,
  PLACE_NAME_MAX,
  PLACE_TEXT_MAX,
  Place,
  PlaceDraft,
  PlaceLocation,
  PlaceSetting,
  PlaceType,
  Visit,
  VisitDraft,
} from '../../core/days-out-models';
import { Picture } from '../../core/models';
import { POUNDS_PATTERN, parsePounds, poundsForInput } from '../../core/money';
import { WEB_ADDRESS, withScheme } from '../../core/web-address';

/** What the place sheet edits: '' for none, as a <select> needs a string. */
export interface PlaceForm {
  name: string;
  area: string;
  url: string;
  type: PlaceType | '';
  setting: PlaceSetting | '';
  facilities: Record<Facility, boolean>;
  timeNeeded: string;
  notes: string;
}

export const placeSchema = schema<PlaceForm>((p) => {
  validate(p.name, ({ value }) =>
    value().trim() ? null : { kind: 'required', message: 'Give the place a name.' },
  );
  maxLength(p.name, PLACE_NAME_MAX);
  maxLength(p.area, PLACE_NAME_MAX);
  pattern(p.url, WEB_ADDRESS, { message: 'Enter a web address, like example.com.' });
  maxLength(p.url, 2000);
  maxLength(p.timeNeeded, PLACE_NAME_MAX);
  maxLength(p.notes, PLACE_TEXT_MAX);
});

/** A new place, or one as it is, to change. */
export function placeForm(place: Place | null): PlaceForm {
  const has = (f: Facility) => place?.facilities.includes(f) ?? false;
  return {
    name: place?.name ?? '',
    area: place?.area ?? '',
    url: place?.url ?? '',
    type: place?.type ?? '',
    setting: place?.setting ?? '',
    facilities: {
      parking: has('parking'),
      toilets: has('toilets'),
      food: has('food'),
      pushchair: has('pushchair'),
      dogs: has('dogs'),
    },
    timeNeeded: place?.timeNeeded ?? '',
    notes: place?.notes ?? '',
  };
}

export function toPlace(
  form: PlaceForm,
  location: PlaceLocation | null,
  picture: Picture | null,
): PlaceDraft {
  return {
    name: form.name.trim(),
    area: form.area.trim(),
    url: form.url.trim() ? withScheme(form.url) : '',
    location,
    type: form.type || null,
    setting: form.setting || null,
    facilities: FACILITIES.filter((f) => form.facilities[f]),
    timeNeeded: form.timeNeeded.trim(),
    notes: form.notes.trim(),
    picture,
  };
}

export interface VisitForm {
  date: string;
  /** '' until chosen, then '1' to '5'. */
  rating: string;
  comments: string;
  /** Pounds, as typed. */
  cost: string;
  goAgain: GoAgain | '';
}

/** `today` as yyyy-mm-dd: a visit can't be after it. */
export const visitSchema = (today: () => string) =>
  schema<VisitForm>((v) => {
    required(v.date, { message: 'Choose the day you went.' });
    validate(v.date, ({ value }) =>
      value() > today() ? { kind: 'future', message: "That day hasn't happened yet." } : null,
    );
    required(v.rating, { message: 'Choose how many stars.' });
    maxLength(v.comments, PLACE_TEXT_MAX);
    pattern(v.cost, POUNDS_PATTERN, { message: 'Enter an amount in pounds, like 45.' });
  });

export function visitForm(visit: Visit | null, today: string): VisitForm {
  return {
    date: visit?.date ?? today,
    rating: visit ? String(visit.rating) : '',
    comments: visit?.comments ?? '',
    cost: visit && visit.cost !== null ? poundsForInput(visit.cost) : '',
    goAgain: visit?.goAgain ?? '',
  };
}

export const toVisit = (form: VisitForm): VisitDraft => ({
  date: form.date,
  rating: Number(form.rating),
  comments: form.comments.trim(),
  cost: parsePounds(form.cost),
  goAgain: form.goAgain || null,
});
