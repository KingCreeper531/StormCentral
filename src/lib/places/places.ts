/**
 * Who lives and what is mapped inside a shape, for a warning's card and the signs on the map.
 *
 * Everything comes from small files, one for each square degree (public/places/, made by scripts/build-places.py).
 * This part is small enough to be in any page: the rest, and the list of the files there are, loads with the first
 * question.
 */
import type { Geometry } from "geojson";

/** "emergencyHospital": a rural emergency hospital, with an emergency room day and night and no beds. */
export type PlaceKind = "school" | "care" | "mobileHomes" | "airport" | "hospital" | "emergencyHospital";

export interface StormPlace {
  /** The same for as long as the place stays where it is in the lists. */
  id: string;
  kind: PlaceKind;
  /** Null: the list has none. */
  name: string | null;
  lat: number;
  lon: number;
}

/**
 * What our lists don't have in some states, or only a small part of. "None mapped" would be wrong there: say that there is
 * no list, and beside a number that it isn't all. "assistedLiving": the `care` places are nearly all nursing homes, or
 * without the many small homes.
 */
export type Gap = "assistedLiving" | "mobileHomes" | "privateSchools";

export interface AreaAnswer {
  /** Everyone counted there; say `aboutPeople()` of it. */
  people: number;
  places: StormPlace[];
  /** Empty nearly everywhere. */
  missing: Gap[];
}

/** Kinds that may be shown. A hospital's list doesn't say whether it's open, has room or has an emergency room, so nor does the app. */
export const SHOWN_KINDS: readonly PlaceKind[] = ["hospital", "emergencyHospital", "school", "care", "mobileHomes", "airport"];

/** The year or years each list is from, for the small print ("" for one that isn't in the files). */
export { LIST_YEARS } from "./years";

/** Whose lists they are, for the corner of the map (HTML). credits.ts has each with its terms. */
export const PLACES_CREDIT =
  'Places: National Center for Education Statistics, Centers for Medicare &amp; Medicaid Services, Federal Aviation Administration, <a href="https://source.coop/seerai/hifld">HIFLD Archive (SeerAI)</a> <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, Overture Maps Foundation';

/** The Census the people are from. */
export const PEOPLE_YEAR = 2020;

/** The rest of the code. Null: it didn't load. */
const answers = () => import("./answer").catch(() => null);

/**
 * Who lives and what is mapped inside a shape. Null: can't say (a file didn't load, too large, or no shape), or no
 * longer wanted (`signal`). It never throws.
 *
 * Only for shapes from the National Weather Service: the files know nobody in Canada or Mexico, so a warning that lies
 * right across the border would come out as nearly empty.
 */
export async function insideArea(shape: Geometry | null | undefined, signal?: AbortSignal): Promise<AreaAnswer | null> {
  if (!shape || signal?.aborted) return null;
  return (await answers())?.insideArea(shape, signal) ?? null;
}

/** Places for signs in a view [west, south, east, north]. Null: couldn't load, too large (more than about 3 x 3 degrees), or no longer wanted. It never throws. */
export async function placesIn(view: readonly [number, number, number, number], signal?: AbortSignal): Promise<StormPlace[] | null> {
  if (signal?.aborted) return null;
  return (await answers())?.placesIn(view, signal) ?? null;
}

/** Two leading digits: more would claim more than a count from 2020 can. */
export function aboutPeople(n: number): number {
  if (!(n > 0) || !Number.isFinite(n)) return 0;
  const whole = Math.round(n);
  const unit = 10 ** Math.max(0, String(whole).length - 2);
  return Math.round(whole / unit) * unit;
}
