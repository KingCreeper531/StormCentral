/**
 * What falls at the Canadian station nearest to a place, by Environment Canada's page for the city there. Canada's airports
 * don't tell whether they have a sensor (lib/aviation/now), but this page is what the country itself goes by. The browser
 * asks for it directly, so it costs our server nothing. Loaded with the word of the airports (lib/aviation/word): a piece of its own would weigh on every first load.
 */
import { getJson } from "./api/http";
import type { Forecast, StationNow } from "./api/forecast-shape";
import type { CityPage } from "./canada-city";
import { isIce, isSnow, isStorm } from "./day-chance";
import { trueNow } from "./feeds/true-time";
import { haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { measuredNow } from "./weather/day-view";
import { worse } from "./weather/now-word";
import { precipKind } from "./weather/rain-outlook";
import { oneStop } from "./weather/say-time";
import { convertDistanceKm, type UnitPrefs } from "./weather/units";
import { clockIn } from "./weather/view";
import { describeCode } from "./weather/wmo";

/** Stations report once an hour, some a little late: two hours long the word of one stands. */
const SEEN_MS = 2 * 3_600_000;
/** A station farther away than this, often behind a bay or a range of hills, says nothing about the place. */
const STATION_KM = 30;

/** What falls by the station's words, as a weather code; null when nothing does, or only near it, before, or along the ground. */
export function stationCode(words: string): number | null {
  const w = words.toLowerCase().replace(/\b(?:and |with )?(?:blowing|drifting) snow\b/g, "").replace(/\b(?:recent|distant|near)\b.*$/, "").trim();
  if (!w) return null;
  const step = /\blight\b/.test(w) ? 0 : /\bheavy\b/.test(w) ? 2 : 1;
  if (/thunder/.test(w)) return /hail/.test(w) ? 96 : 95;
  if (/freezing rain/.test(w)) return [66, 66, 67][step]!;
  if (/freezing drizzle/.test(w)) return [56, 56, 57][step]!;
  if (/\brain/.test(w) && /snow/.test(w)) return 68;
  if (/snow grains|ice crystals/.test(w)) return /grains/.test(w) ? 77 : null;
  if (/flurr|snow ?shower/.test(w)) return [85, 85, 86][step]!;
  if (/snow/.test(w)) return [71, 73, 75][step]!;
  if (/shower/.test(w)) return [80, 81, 82][step]!;
  if (/rain/.test(w)) return [61, 63, 65][step]!;
  if (/drizzle/.test(w)) return [51, 53, 55][step]!;
  // Ice pellets have no code of their own.
  return /pellets|hail/.test(w) ? 68 : null;
}

/** "49.21N", "57.39W". */
const degrees = (v: unknown): number => {
  const m = /^(\d+(?:\.\d+)?)([NSEW])$/.exec(typeof v === "string" ? v.trim() : "");
  return m ? Number(m[1]) * (m[2] === "S" || m[2] === "W" ? -1 : 1) : NaN;
};

/** What the station on this page reports, when something falls there; null else, also when it's far off or old. */
export function parseStation(page: CityPage, place: LatLon, now: number): StationNow | null {
  const seen = page.properties?.currentConditions;
  const at = Date.parse(seen?.timestamp?.en ?? "");
  const [lat, lon] = [degrees(seen?.station?.lat?.en), degrees(seen?.station?.lon?.en)];
  const name = seen?.station?.value?.en?.trim();
  const code = stationCode(seen?.condition?.en ?? "");
  if (code == null || !name || !(now - at <= SEEN_MS) || at - now > SEEN_MS) return null;
  const km = haversineKm(place, { lat, lon });
  return km <= STATION_KM ? { code, name, km, at } : null;
}

export async function fetchStation(place: LatLon, signal?: AbortSignal): Promise<StationNow | null> {
  // With the list of its cities, which nobody else needs.
  const city = (await import("./canada-forecast")).nearestCity(place);
  return city && parseStation(await getJson<CityPage>(`https://api.weather.gc.ca/collections/citypageweather-realtime/items/${city.id}?f=json`, { signal, timeoutMs: 10_000 }), place, trueNow());
}

const stationHolds = (s: StationNow, now: number): boolean => now - s.at <= SEEN_MS;

/** Up to here (km) what falls at a station counts as falling at the place: 10 miles, as with an airport's thunder. */
const HERE_KM = 16.1;

/**
 * What falls at the nearest Canadian station, against a forecast that has it dry: from close by it's the page's word for
 * now. From further off, or where it's too warm here for its snow, the page only names it. Either way `Doubt` keeps it from saying dry.
 */
export function withStation(f: Forecast, station: StationNow, now: number): Forecast {
  if (!stationHolds(station, now) || !measuredNow(f.current.time, now)) return f;
  const kind = precipKind(f.current.temp);
  const fits = isStorm(station.code) || (isSnow(station.code) || isIce(station.code) ? kind !== "rain" : kind !== "snow");
  const here = station.km <= HERE_KM && fits;
  const own = (f.current.code ?? 0) >= 51 ? f.current.code : null;
  const current = { ...f.current, station };
  if (!here) return { ...f, current };
  const code = worse(station.code, own);
  // The hour we're in as well, which the chart calls "Now": its weather stands at its end.
  const at = f.hourly.time.findIndex((x) => x * 1000 > now);
  return { ...f, current: { ...current, code, falls: true }, hourly: { ...f.hourly, code: f.hourly.code.map((c, i) => (i === at ? code : c)) } };
}

/** "Light snow at Deer Lake Airport, 4 km away, 5:30 AM.": where and when, on Daily and on Radar; null once the report is too old. */
export function stationText(s: StationNow, { t, units: { distance }, zone, now }: { t: Translator; units: UnitPrefs; zone: string; now: number }): string | null {
  const km = `${Math.max(1, Math.round(convertDistanceKm(s.km, distance)))}\u00a0${distance}`;
  return stationHolds(s, now) ? oneStop(t("{what} at {station}, {distance} away, {time}.", { what: t(describeCode(s.code).label), station: s.name, distance: km, time: clockIn(zone, s.at, t.locale) })) : null;
}
