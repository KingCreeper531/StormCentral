/**
 * What the airports around a place report right now: rain or snow, or nothing. Radar's sentence goes by it
 * (lib/radar/reading-words.ts), since half of all light snow has no echo at all. Only airports whose sensor tells rain
 * from snow, for the others say nothing about it.
 */
import { bearingDeg, haversineKm, type LatLon } from "../geo";
import type { SkyCode } from "../weather/sky";
import { parseWeather, type WxGroup } from "./weather";

export interface AirportNow extends LatLon {
  id: string;
  /** Its town, "Duluth"; null when it isn't known. */
  town: string | null;
  /** Where it stands, when its name isn't an airport's: "Central Park, New York", "Wolf Creek Pass"; "" without one to give. */
  station?: string;
  /** When it reported, epoch ms. */
  at: number;
  /** What falls, as reported: "-SN", "FZRA", and "TS" where it only thunders; empty when nothing does. */
  falls: string;
  /** Its sky as a code (lib/weather/sky), missing when the report says nothing sure about it. */
  sky?: SkyCode;
  /** A machine alone reports, which sees no cloud over 12,000 feet: there may be more. */
  skyLeast?: true;
  /** Something falls there, and did by its report before too, 20 to 75 minutes older: it goes on. Not known right after our server has started. */
  goesOn?: true;
  /** When its last report with something falling was (epoch ms), where nothing does now: within six hours, as far as our server remembers. */
  wetAt?: number;
  /** Its height, in metres, when that's known. */
  elevM?: number;
  /** Its air, °C, when its report has it. */
  tempC?: number;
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
/** Thunder is heard about 10 miles away, and up to there it's time to go inside. */
export const HEARD_KM = 16.1;
/**
 * An airport further above or below a place than this says nothing about it: on Sunlight Peak (3,229 m) it snows hard
 * while it rains in Glenwood Springs (1,757 m), 9 miles off.
 */
const OTHER_HEIGHT_M = 500;
/** Those of the airports near a place that are at about its height (`elevM`; 0 or nothing where the forecast doesn't know it, then the lowest one's stands for it). */
export function atItsHeight(near: readonly AirportNow[], elevM: number | null | undefined): AirportNow[] {
  const ground = elevM || Math.min(...near.map((a) => a.elevM ?? Infinity));
  return near.filter((a) => a.elevM == null || Math.abs(a.elevM - ground) <= OTHER_HEIGHT_M);
}
/** The air gets so much colder with each metre up. */
const COLDER_C = 0.0065;
/** An airport's own air at the height of a place (`elevM`), °C; null when it isn't known. */
export function airAt({ tempC, elevM }: Pick<AirportNow, "tempC" | "elevM">, placeM: number | null | undefined): number | null {
  if (tempC == null) return null;
  return elevM == null || !placeM ? tempC : tempC + (elevM - placeM) * COLDER_C;
}
/** With its own air up to so warm an airport's snow may be the place's. */
export const EITHER_C = 3;
/** So near an airport's snow is believed however warm the forecast; from there on it's "either" at most where the forecast has more than 3 °C, and nothing above 4. */
const [SURE_KM, FAR_C, FAR_MOST_C] = [20, 3, 4];
/**
 * What an airport's snow, also mixed with rain, comes to at a place where the forecast is too warm for it (`temp`, °C):
 * "snow", "either" where that word isn't sure enough, null where it says nothing. By the airport's own air at the place's
 * height. Counted with rain in a forecast above 1 °C where something fell at the place (winters 2023/24 and 2024/25, 53
 * places): it was snow in 94 and 82 of 100 up to 1 °C there and within 20 km, in 82 and 73 from 1 to 2 °C, in 46 and 42 from
 * 2 to 3 °C. Further off, up to 1 °C there, it was 62 and 42 where the forecast had 3 to 4 °C, and 13 and 42 above. In a winter
 * nobody had looked at (2022/23) reports of 20 to 60 minutes were right in 84 of 100 up to 1 °C, near and further off, new ones
 * in 88 and 81; from 2 to 3 °C it was 45 near and 42 further off.
 */
export function snowHere({ airport, km }: { airport: Pick<AirportNow, "tempC" | "elevM">; km: number }, elevM: number | null | undefined, temp: number): "snow" | "either" | null {
  const air = airAt(airport, elevM);
  const near = km < SURE_KM;
  if (air == null || (!near && temp > FAR_MOST_C) || air > EITHER_C) return null;
  return air <= 1 && (near || temp <= FAR_C) ? "snow" : "either";
}
/** 33 °F: from here down rain can freeze where it lands. */
export const FREEZES_C = 0.56;
/** Freezing rain within earshot of the place, whose own air lets it freeze, there or at the place's height: it counts however warm the forecast. The cold lies low then, so a place further down isn't warmer for sure: with 0.56 to 2 °C by the height, 54 of 66 looks had ice, snow, something unknown or rain at 33 °F or less there (two winters). Where that had above 2 °C and something fell, it was ice in 19 of 29 looks: in 12 of 13 beside a dry forecast, but only in 7 of 15 beside one with rain. It isn't sure there, and errs on the safe side. */
export const iceHere = ({ airport, km, falls }: Pick<NearestReport, "airport" | "km" | "falls">, elevM: number | null | undefined): boolean => isIce(falls) && km <= HEARD_KM && Math.min(airport.tempC ?? Infinity, airAt(airport, elevM) ?? Infinity) <= FREEZES_C;
/** From so many minutes on a report is an old one: a dry one can give way to fresher ones (reportsNear), and its age is told. */
export const AGED_MIN = 30;
/** So many airports are asked for freezing rain: the nearest alone told of it at 59 of 185 places that had some, three at 78. */
const ICE_OF = 3;

/** What falls, and thunder without rain (over half of all reports of thunder); not what blows about, or what's somewhere near. */
const FALLING = /^(DZ|RA|SN|SG|IC|PL|GR|GS|UP)$/;
export function fallingIn(token: string): WxGroup | null {
  const w = parseWeather(token);
  return w && w.intensity !== "vicinity" && w.descriptor !== "DR" && w.descriptor !== "BL" && (w.phenomena.some((p) => FALLING.test(p)) || isThunder(w)) ? w : null;
}

const COVERS: readonly (readonly [string, SkyCode])[] = [["OVC", 3], ["BKN", 4], ["SCT", 2], ["FEW", 1]];
/** The sky of a report (without its remarks) by its most clouded layer: FEW to 2 eighths, SCT to 4, BKN to 7, OVC all of it. */
export function skyIn(body: string): Pick<AirportNow, "sky" | "skyLeast"> {
  if (/\sVV\d/.test(body)) return {};
  const most = COVERS.find(([layer]) => new RegExp(`\\s${layer}\\d{3}`).test(body));
  // "CLR" is a machine's word: nothing under 12,000 feet. "SKC" is a person's.
  if (!most) return /\sSKC\b/.test(body) ? { sky: 0 } : {};
  return { sky: most[1], ...(/\sAUTO\s/.test(body) && most[1] !== 3 && { skyLeast: true }) };
}

/** "Oklahoma City/Will Rogers Wld, OK, US" → "Oklahoma City", "Duluth Intl, MN, US" → "Duluth". "Orange County" stays: Orange is another place. */
export function townOf(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const town = inFull(name.split(/[,/]/)[0]!)
    .replace(/\s+(?:Intl|International|Rgnl|Regional|Muni|Municipal|Arpt|Airport|Airpark|Fld|Field|Exec|Executive)\b.*$/i, "")
    .replace(/\bCo$/, "County")
    .trim();
  // Named after somebody.
  return town.length > 1 && !/\b(?:Mem|Meml|Memorial)\b/i.test(town) ? town : null;
}

const AIRPORT = /\b(?:Intl|International|Rgnl|Regional|Muni|Municip|Municipal|Arpt|Airport|Airpark|Arpk|Aprk|Air Park|Air Term|Airfld|Airfield|Arfld|Arfd|Afld|Jetport|Spaceport|Space Port|Fld|Field|Exec|Executive|Wld|World|Metro|Metropolitan|Natl|Downtown|Cnty|County|Mem|Meml|Memorial|AFB|SFB|AFP|ANGB|JNGB|ARB|AAF|NAS|MCAS)\b/i;
/** The feed's names are cut short: "Mt Airy", "Copper Mtn". */
const LONG: Record<string, string> = { Mtn: "Mountain", Mt: "Mount", Ft: "Fort", Cnty: "County", Spgs: "Springs" };
const inFull = (name: string) => name.replace(/\b(?:Mtn|Mt|Ft|Cnty|Spgs)\b/g, (w) => LONG[w]!);
/**
 * Not every station that reports as airports do is one: "New York/Central Park", or those on Colorado's passes. Only a
 * name that says so is an airport's (one called after a county or a person is, too); for any other, where it stands.
 */
export function stationOf(name: unknown): string | undefined {
  if (typeof name !== "string") return "";
  const [at = "", more = ""] = name.split(",")[0]!.split("/").map((x) => inFull(x.trim()));
  if (AIRPORT.test(name)) return undefined;
  return at === "UNK" ? "" : more ? `${more}, ${at}` : at;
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
  /** The nearest with freezing rain or drizzle, of the three nearest, or the one that speaks for the place. */
  ice: NearestReport | null;
  /** All where something falls, the nearest first. */
  falling: NearestReport[];
}

export const isIce = (falls: WxGroup | null | undefined) => falls?.descriptor === "FZ";
/** Thunder at the airport itself. */
export const isThunder = (falls: WxGroup | null | undefined) => falls?.descriptor === "TS" || falls?.thunder === "here";
/** Whether rain or snow falls there: where it only thunders, none does. */
export const isWetThere = (falls: WxGroup | null | undefined): boolean => !!falls && falls.phenomena.some((p) => FALLING.test(p));

/** What an airport's word is, of all that it reports: ice, then what falls, with thunder where it has that as well ("TS -RA"). */
function wordOf(groups: readonly WxGroup[]): WxGroup | null {
  const word = groups.find(isIce) ?? groups.find(isWetThere) ?? groups[0] ?? null;
  return word && !isThunder(word) && groups.some(isThunder) ? { ...word, thunder: "here" } : word;
}

/** What the airports nearest to a place report. `elevM`: the place's height (`atItsHeight`). */
export function reportsNear(airports: readonly AirportNow[] | undefined, p: LatLon & { elevM?: number | null }, now: number): ReportsNear {
  const near = (airports ?? [])
    .map((airport): NearestReport => {
      const groups = airport.falls.split(" ").flatMap((token) => fallingIn(token) ?? []);
      return { airport, km: haversineKm(p, airport), deg: bearingDeg(p, airport), minutes: Math.max(0, (now - airport.at) / 60_000), falls: wordOf(groups) };
    })
    .filter(({ airport, km }) => km <= NEAR_KM && now - airport.at <= OLDEST_AGED_MS && airport.at - now <= AHEAD_MS)
    .sort((a, b) => a.km - b.km);
  const level = new Set(atItsHeight(near.map((r) => r.airport), p.elevM));
  const here = near.filter(({ airport }) => level.has(airport));
  const nearest = here.find((r) => now - r.airport.at <= OLDEST_MS) ?? null;
  // An old dry report gives way when two or more fresh ones have something and no fresh one is dry: then it really fell at
  // the place 71 times in 100. With one of them, or a dry one among them, only 40 to 46 times (1,527 places, winters 2022 to 2026).
  const fresh = nearest && !nearest.falls && nearest.minutes > AGED_MIN ? here.filter((r) => r.minutes <= AGED_MIN) : [];
  const wetter = fresh.length > 1 && fresh.every((r) => isWetThere(r.falls)) ? fresh[0]! : null;
  // Thunder needs no second one: within 25 miles of a fresh report of it, it thundered at the place or within 10 miles 40
  // times in 100, against 3 beside an old dry report alone (five states, first week of July 2026).
  // From further off than it's heard it doesn't silence a nearer airport's rain, and never one's ice.
  const storm = fresh.find((r) => isThunder(r.falls)) ?? null;
  const speaks = (storm && wetter && (isIce(wetter.falls) || storm.km > HEARD_KM) ? wetter : (storm ?? wetter)) ?? nearest;
  return { nearest: speaks, falling: here.filter((r) => r.falls), ice: here.slice(0, ICE_OF).find((r) => isIce(r.falls)) ?? (isIce(speaks?.falls) ? speaks : null) };
}
