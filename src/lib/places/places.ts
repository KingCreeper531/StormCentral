/**
 * Who lives and what is mapped inside a shape, for a warning's card and the signs on the map.
 *
 * Everything comes from small files, one for each square degree (public/places/, made by scripts/build-places.py).
 * This part is small enough to be in any page: the rest, and the list of the files there are, loads with the first
 * question.
 */
import type { Geometry } from "geojson";

export type PlaceKind = "school" | "care" | "mobileHomes" | "airport" | "hospital";

export interface StormPlace {
  /** The same for as long as the place stays where it is in the lists. */
  id: string;
  kind: PlaceKind;
  /** Null: the list has none. */
  name: string | null;
  lat: number;
  lon: number;
}

export interface AreaAnswer {
  /** Everyone counted there; say `aboutPeople()` of it. */
  people: number;
  places: StormPlace[];
}

/** Kinds that may be shown. Hospitals are in the files only if they come from a current list, and stay out of here until they are checked. */
export const SHOWN_KINDS: readonly PlaceKind[] = ["school", "care", "mobileHomes", "airport"];

/** The year or years each list is from, for the small print. */
export const LIST_YEARS: Record<PlaceKind, string> = {
  school: "2023–24",
  care: "2022",
  mobileHomes: "2022",
  airport: "2025",
  hospital: "2023",
};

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
