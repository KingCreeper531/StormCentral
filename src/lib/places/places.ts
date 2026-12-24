/** Stand-in with the real module's interface, until its files are here. It answers "not known" to everything. */
import type { Geometry } from "geojson";

export type PlaceKind = "school" | "care" | "mobileHomes" | "airport" | "hospital";
export interface StormPlace {
  id: string;
  kind: PlaceKind;
  name: string | null;
  lat: number;
  lon: number;
}
export interface AreaAnswer {
  people: number;
  places: StormPlace[];
}

export const SHOWN_KINDS: readonly PlaceKind[] = ["airport", "school", "care", "mobileHomes"];
export const LIST_YEARS: Record<PlaceKind, string> = { school: "2024", care: "2024", mobileHomes: "2024", airport: "2024", hospital: "2024" };
export const PEOPLE_YEAR = 2020;
/** Where the lists come from, in the words their owners ask for. */
export const PLACES_CREDIT = "";

export async function insideArea(shape: Geometry | null | undefined, signal?: AbortSignal): Promise<AreaAnswer | null> {
  void shape;
  void signal;
  return null;
}

export async function placesIn(view: readonly [number, number, number, number], signal?: AbortSignal): Promise<StormPlace[] | null> {
  void view;
  void signal;
  return null;
}

/** Two leading digits: more would claim more than a count of 2020 can. */
export function aboutPeople(n: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1);
  return Math.round(n / step) * step;
}
