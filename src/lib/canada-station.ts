/**
 * What falls at the Canadian station nearest to a place, by Environment Canada's page for the city there. Canada's airports
 * don't tell whether they have a sensor (lib/aviation/now), but this page is what the country itself goes by. The browser
 * asks for it directly, so it costs our server nothing. It goes the way of the American airports' reports (lib/aviation/word).
 */
import { getJson } from "./api/http";
import type { CityPage } from "./canada-city";
import { trueNow } from "./feeds/true-time";
import { haversineKm, type LatLon } from "./geo";
import { describeCode } from "./weather/wmo";

/** A station farther away than this is often behind a bay or a range of hills. */
const STATION_KM = 30;
const AHEAD_MS = 10 * 60_000;

export interface StationNow extends LatLon {
  /** "Light snow", to be translated. */
  what: string;
  /** WMO code; null for what the codes have no word for. */
  code: number | null;
  /** "Deer Lake Airport". */
  name: string;
  km: number;
  /** When it was reported, epoch ms. */
  at: number;
  /** Its own air, °C. */
  tempC?: number;
}

/** What falls by the station's words; null when nothing does, or only near it, before, or along the ground. */
export function fallsBy(words: string): Pick<StationNow, "what" | "code"> | null {
  const w = words.toLowerCase().replace(/\b(?:and |with |light |heavy )*(?:blowing|drifting) snow\b/g, "").split(/[,;]| and /).filter((x) => !/\b(?:recent|distant|near|nearby|vicinity)\b/.test(x)).join(" and ").trim();
  const step = /\blight\b/.test(w) ? 0 : /\bheavy\b/.test(w) ? 2 : 1;
  const of = (...codes: number[]) => ({ code: codes[step] ?? codes[0]!, what: describeCode(codes[step] ?? codes[0]!).label });
  if (/thunder/.test(w)) return of(/hail/.test(w) ? 96 : 95);
  if (/freezing rain/.test(w)) return of(66, 66, 67);
  if (/freezing drizzle/.test(w)) return of(56, 56, 57);
  if (/ice pellets/.test(w)) return { code: null, what: "Ice pellets" };
  if (/hail/.test(w)) return { code: null, what: "Hail" };
  if (/\brain/.test(w) && /snow/.test(w)) return of(68);
  if (/snow grains/.test(w)) return of(77);
  if (/flurr|snow ?shower/.test(w)) return of(85, 85, 86);
  if (/snow/.test(w)) return of(71, 73, 75);
  if (/shower/.test(w)) return of(80, 81, 82);
  if (/rain/.test(w)) return of(61, 63, 65);
  return /drizzle/.test(w) ? of(51, 53, 55) : null;
}

/** "49.21N", "57.39W". */
const degrees = (v: unknown): number => {
  const m = /^(\d+(?:\.\d+)?)([NSEW])$/.exec(typeof v === "string" ? v.trim() : "");
  return m ? Number(m[1]) * (m[2] === "S" || m[2] === "W" ? -1 : 1) : NaN;
};

/** What the station on this page reports, when something falls there and it's near. How old it may be, whoever tells of it says. */
export function parseStation(page: CityPage, place: LatLon, now: number): StationNow | null {
  const seen = page.properties?.currentConditions;
  const at = Date.parse(seen?.timestamp?.en ?? "");
  const name = seen?.station?.value?.en?.trim();
  const falls = fallsBy(seen?.condition?.en ?? "");
  if (!falls || !name || !(at - now <= AHEAD_MS)) return null;
  const where = { lat: degrees(seen?.station?.lat?.en), lon: degrees(seen?.station?.lon?.en) };
  const km = haversineKm(place, where);
  const tempC = seen?.temperature?.value?.en;
  return km <= STATION_KM ? { ...falls, name, ...where, km, at, ...(typeof tempC === "number" && Number.isFinite(tempC) && { tempC }) } : null;
}

export async function fetchStation(place: LatLon, signal?: AbortSignal): Promise<StationNow | null> {
  // With the list of its cities, which nobody else needs.
  const city = (await import("./canada-forecast")).nearestCity(place);
  return city && parseStation(await getJson<CityPage>(`https://api.weather.gc.ca/collections/citypageweather-realtime/items/${city.id}?f=json`, { signal, timeoutMs: 8_000 }), place, trueNow());
}
