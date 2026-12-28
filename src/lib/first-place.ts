import type { WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";
import type { Translator } from "./i18n/core";

/** [the states' codes, south, west, north, east, its forecast zones by their names]. */
type Island = readonly [state: string, south: number, west: number, north: number, east: number, zones: RegExp];
const ISLANDS: readonly Island[] = [
  ["GU", 13.1, 144.5, 13.8, 145.1, /^Guam/],
  ["MP", 13.95, 145, 14.35, 145.4, /^Rota/],
  ["MP", 14.85, 145.5, 15.08, 145.7, /^Tinian/],
  ["MP", 15.08, 145.65, 15.35, 145.9, /^Saipan/],
  ["VI", 18.2, -65.1, 18.45, -64.6, /^St\. ?Thomas/],
  ["VI", 17.6, -65, 17.85, -64.5, /^St\.? ?Croix/],
  ["PR", 18.25, -65.45, 18.4, -65.18, /^Culebra/],
  ["PR", 18.05, -65.6, 18.2, -65.25, /^Vieques/],
  ["AS", -14.45, -170.9, -14.2, -170.5, /^Tutuila/],
  ["AS", -14.4, -169.8, -14.1, -169.3, /^Manua/],
  ["HI", 21.75, -160.35, 22.05, -160, /^Niihau/],
  ["HI", 21.8, -159.85, 22.3, -159.25, /Kauai/],
  ["HI", 21.2, -158.35, 21.75, -157.6, /Oahu|Honolulu|Ewa|Koolau|Olomana|Waianae/],
  ["HI", 21, -157.35, 21.25, -156.7, /Molokai/],
  ["HI", 20.7, -157.1, 20.95, -156.78, /Lanai/],
  ["HI", 20.5, -156.72, 21.05, -155.95, /Maui|Haleakala|Kipahulu/],
  ["HI", 18.85, -156.1, 20.3, -154.75, /Big Island|Kona|Kohala/],
];
/** What several islands together are called, by the codes of their states. */
const TOGETHER: Readonly<Record<string, string>> = { GU: "Mariana Islands", MP: "Mariana Islands", VI: "U.S. Virgin Islands", PR: "Puerto Rico", HI: "Hawaii", AS: "American Samoa" };

/** "St.Thomas...St. John.. and Adjacent Islands", as San Juan's office writes it. */
const tidy = (zone: string) => zone.trim().replace(/\.{2,}\s*/g, ", ").replace(/\bSt(?:\.\s*|\s+)(?=[A-Z])/g, "St. ").replace(/, and Adjacent/, " and nearby").replace("nearby Islands", "nearby islands");

/** Where an alert lies for a place: over it, or so far from it. */
export interface Lies {
  inside: boolean;
  distanceKm: number;
}

/** In the lists: where it is (`placeLine`), and how far from the person's place, for one that's near it. */
export type Where = (a: WeatherAlert) => [place: string, away?: string | false];

/**
 * Where an alert is, said to somebody at `near`. One that's over their place goes by that place, "Richmond and 66 more":
 * the first of its areas, as it comes, is somebody else's. Never by an area that is called like it: Richmond County lies
 * far from the city. One nearby goes by its nearest county, where `nearest` can tell. `lies`: missing when neither is known.
 */
export function placeLine(a: Pick<WeatherAlert, "areaDesc" | "states">, near: LatLon & { name: string }, lies: Lies | undefined, nearest: ((areaDesc: string, at: LatLon) => string | null) | undefined, t: Translator): string {
  const more = a.areaDesc.match(/; *\w/g)?.length;
  const first = firstPlace(a, near, t);
  const place = lies && (lies.inside ? t(near.name).split(",")[0]!.trim() : (nearest?.(a.areaDesc, near) ?? first));
  return more && place ? t("{place} and {n} more", { place, n: more }) : first;
}

/**
 * Where an alert is, for a small card: its first county or forecast zone, with the state, which zones come without.
 * One for several islands is headed by the place's own, or by what they're called together: "Guam" over a warning
 * for Saipan too would pass for somebody else's.
 */
export function firstPlace(a: Pick<WeatherAlert, "areaDesc" | "states">, near: LatLon & { name?: string }, t: Translator): string {
  const zones = a.areaDesc.split(";").map(tidy);
  const states = a.states ?? [];
  const with_ = (name: string, of: readonly string[]) => [name, of.join("/")].filter(Boolean).join(", ");
  if (zones.length > 1 && states.length && states.every((s) => s in TOGETHER)) {
    const home = ISLANDS.filter(([state, s, w, n, e]) => states.includes(state) && near.lat >= s && near.lat <= n && near.lon >= w && near.lon <= e);
    for (const [state, , , , , named] of home) {
      const own = zones.find((z) => named.test(z));
      if (own) return with_(own, [state]);
    }
    // "San Juan and Vicinity": a part of an island that is called after the place.
    const town = near.name?.split(",")[0]!.trim();
    const own = town && zones.find((z) => z.startsWith(town));
    if (own) return with_(own, states.length > 1 ? [] : states);
    return [...new Set(states.map((s) => t(TOGETHER[s]!)))].join(", ");
  }
  return with_(zones[0]!, states);
}
