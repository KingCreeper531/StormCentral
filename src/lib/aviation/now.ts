/**
 * What the airports around a place report right now: rain or snow, or nothing. Radar's sentence goes by it
 * (lib/radar/reading-words.ts), since half of all light snow has no echo at all. Only airports whose sensor tells rain
 * from snow, for the others say nothing about it.
 */
import { bearingDeg, haversineKm, type LatLon } from "../geo";
import { parseWeather, type WxGroup } from "./decode";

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
/** Up to an hour old a report is nearly as good as a new one (counted); airports report every hour, a few minutes late. */
const OLDEST_MS = 75 * 60_000;

/** What falls, not what blows about or falls somewhere near. */
const FALLING = /^(DZ|RA|SN|SG|IC|PL|GR|GS|UP)$/;
export function fallingIn(token: string): WxGroup | null {
  const w = parseWeather(token);
  return w && w.intensity !== "vicinity" && w.descriptor !== "DR" && w.descriptor !== "BL" && w.phenomena.some((p) => FALLING.test(p)) ? w : null;
}

/** "Oklahoma City/Will Rogers Wld, OK, US" → "Oklahoma City", "Duluth Intl, MN, US" → "Duluth". */
export function townOf(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const town = name
    .split(/[,/]/)[0]!
    .replace(/\s+(?:Intl|International|Rgnl|Regional|Muni|Mun|Municipal|County|Co|Arpt|Airport|Airpark|Fld|Field|Mem|Meml|Memorial|Exec|Executive|Metro|Metropolitan|AFB|AAF|NAS|ANGB|JRB)\b.*$/i, "")
    .trim();
  return town.length > 1 ? town : null;
}

export interface NearestReport {
  airport: AirportNow;
  km: number;
  /** From the place, degrees clockwise from north. */
  deg: number;
  /** What falls there, the most dangerous first; null when nothing does. */
  falls: WxGroup | null;
}

/** The nearest airport with a report that counts for a place, or null. */
export function nearestReport(airports: readonly AirportNow[] | undefined, p: LatLon, now: number): NearestReport | null {
  let best: { airport: AirportNow; km: number } | null = null;
  for (const airport of airports ?? []) {
    const km = haversineKm(p, airport);
    if (km <= NEAR_KM && now - airport.at <= OLDEST_MS && km < (best?.km ?? Infinity)) best = { airport, km };
  }
  if (!best) return null;
  const groups = best.airport.falls.split(" ").flatMap((token) => fallingIn(token) ?? []);
  return { ...best, deg: bearingDeg(p, best.airport), falls: groups.find((g) => g.descriptor === "FZ") ?? groups[0] ?? null };
}
