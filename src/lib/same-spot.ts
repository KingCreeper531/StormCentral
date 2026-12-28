/**
 * When two places count as one: for what is saved, watched and told about. On Android `WarningRules.isSameSpot`.
 * Not told is worse than told twice, so in doubt they're two.
 */
import { haversineKm } from "./geo";

/** A place, with its country's two letters where the search has told them. */
export interface Spot {
  lat: number;
  lon: number;
  country?: string;
}

/** Within one country: the middle of a town, and where somebody is in it. */
const SAME_KM = 1;
/**
 * Where a country isn't known (My location, a link, a place saved earlier). Niagara Falls in New York and in Ontario are
 * 970 m apart, and Derby Line in Vermont and Rock Island in Quebec 320 m, each with another country's warnings.
 */
const UNSURE_KM = 0.3;

export const isSameSpot = (a: Spot, b: Spot): boolean => haversineKm(a, b) < (!a.country || !b.country ? UNSURE_KM : a.country === b.country ? SAME_KM : 0);
