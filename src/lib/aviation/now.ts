/**
 * What the airports around a place report right now: rain or snow, or nothing. Radar's sentence goes by it
 * (lib/radar/reading-words.ts), since half of all light snow has no echo at all. Only airports whose sensor tells rain
 * from snow, for the others say nothing about it.
 */
import { bearingDeg, haversineKm, type LatLon } from "../geo";
import { parseWeather, type WxGroup } from "./weather";

export interface AirportNow extends LatLon {
  id: string;
  /** Its town, "Duluth"; null when it isn't known. */
  town: string | null;
  /** When it reported, epoch ms. */
  at: number;
  /** What falls, as reported: "-SN", "FZRA"; empty when nothing does. */
  falls: string;
}

export interface AirportsNowResponse {
  /** The nearest first. */
  airports: AirportNow[];
}

/** Airports this near are given out: a few more than count, for the place is only known to a tenth of a degree. */
export const NOW_KM = 60;
/** Up to here a report says something about a place: 2 of 3 times the same falls there. */
const NEAR_KM = 40;
/** Up to an hour old a report is nearly as good as a new one (counted). */
const OLDEST_MS = 60 * 60_000;
/** What's told with its age is told a little longer: airports report every hour, a few minutes late, and between two reports of snow the page would say "dry". */
const OLDEST_AGED_MS = 75 * 60_000;
/** A clock may be a little off. A report from further ahead isn't one. */
export const AHEAD_MS = 10 * 60_000;
/** So many airports are asked for freezing rain: the nearest alone told of it at 59 of 185 places that had some, three at 78. */
const ICE_OF = 3;

/** What falls, not what blows about or falls somewhere near. */
const FALLING = /^(DZ|RA|SN|SG|IC|PL|GR|GS|UP)$/;
export function fallingIn(token: string): WxGroup | null {
  const w = parseWeather(token);
  return w && w.intensity !== "vicinity" && w.descriptor !== "DR" && w.descriptor !== "BL" && w.phenomena.some((p) => FALLING.test(p)) ? w : null;
}

/** "Oklahoma City/Will Rogers Wld, OK, US" → "Oklahoma City", "Duluth Intl, MN, US" → "Duluth". "Orange County" stays: Orange is another place. */
export function townOf(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const town = name
    .split(/[,/]/)[0]!
    .replace(/\s+(?:Intl|International|Rgnl|Regional|Muni|Municipal|Arpt|Airport|Airpark|Fld|Field|Exec|Executive)\b.*$/i, "")
    .replace(/\bCo$/, "County")
    .trim();
  // Named after somebody.
  return town.length > 1 && !/\b(?:Mem|Meml|Memorial)\b/i.test(town) ? town : null;
}

export interface NearestReport {
  airport: AirportNow;
  km: number;
  /** From the place, degrees clockwise from north. */
  deg: number;
  /** How old it is. */
  minutes: number;
  /** What falls there, the most dangerous first; null when nothing does. */
  falls: WxGroup | null;
}

export interface ReportsNear {
  /** The nearest airport with a report that counts. */
  nearest: NearestReport | null;
  /** The nearest with freezing rain or drizzle, of the three nearest. */
  ice: NearestReport | null;
  /** All where something falls, the nearest first. */
  falling: NearestReport[];
}

export const isIce = (falls: WxGroup | null | undefined) => falls?.descriptor === "FZ";

/** What the airports nearest to a place report. */
export function reportsNear(airports: readonly AirportNow[] | undefined, p: LatLon, now: number): ReportsNear {
  const near = (airports ?? [])
    .map((airport): NearestReport => {
      const groups = airport.falls.split(" ").flatMap((token) => fallingIn(token) ?? []);
      return { airport, km: haversineKm(p, airport), deg: bearingDeg(p, airport), minutes: Math.max(0, (now - airport.at) / 60_000), falls: groups.find(isIce) ?? groups[0] ?? null };
    })
    .filter(({ airport, km }) => km <= NEAR_KM && now - airport.at <= OLDEST_AGED_MS && airport.at - now <= AHEAD_MS)
    .sort((a, b) => a.km - b.km);
  return { nearest: near.find((r) => now - r.airport.at <= OLDEST_MS) ?? null, falling: near.filter((r) => r.falls), ice: near.slice(0, ICE_OF).find((r) => isIce(r.falls)) ?? null };
}
