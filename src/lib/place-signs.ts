import type { StormPlace } from "./places/places";

/** The places that have had a sign on a map, for the details of the one that was tapped. */
const seen = new Map<string, StormPlace>();
export const rememberPlaces = (places: readonly StormPlace[]) => places.forEach((p) => seen.set(p.id, p));
export const placeById = (id: string) => seen.get(id);
