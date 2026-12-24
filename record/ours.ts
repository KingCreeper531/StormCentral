/**
 * Our forecast for many airports at once, by the app's own code. The app's whole request has about 50 figures, which
 * Open-Meteo counts as five calls; a high, a low and a chance of rain need nine of them, which is one.
 */
import { blendUrl, BLEND_RUN_URL, forecastUrl, parseBlend, parseBlendRun, parseForecast, type Forecast, type RawForecast } from "../src/lib/api/forecast-shape";
import { withDayChances } from "../src/lib/day-chance";
import { LEADS, type Airport, type Said } from "../src/lib/forecast-record";
import { mixUs, runTooOld } from "../src/lib/us-mix";
import { in48States } from "../src/lib/us-outline";
import { valleyDepth } from "../src/lib/valley";
import { cToF } from "../src/lib/weather/units";

/** What of the app's requests goes into the figures. ours.test.ts finds out when the mix comes to need more. */
export const BASE_NEEDS = { hourly: ["temperature_2m", "wind_speed_10m", "wind_gusts_10m", "precipitation_probability"], daily: ["temperature_2m_max", "temperature_2m_min", "precipitation_probability_max"], current: ["temperature_2m"] };
export const BLEND_NEEDS = { hourly: ["temperature_2m", "wind_speed_10m", "wind_gusts_10m", "precipitation_probability"], daily: ["weather_code"], current: [] };

const DROPPED = ["minutely_15", "forecast_minutely_15", "past_minutely_15"];

/** The app's own request, for several places and with only these figures. */
export function lean(urlOf: (lat: number, lon: number) => string, places: readonly Pick<Airport, "lat" | "lon">[], needs: typeof BASE_NEEDS): string {
  const urls = places.map((p) => new URL(urlOf(p.lat, p.lon)));
  const url = urls[0]!;
  for (const key of ["latitude", "longitude", "elevation"]) if (url.searchParams.has(key)) url.searchParams.set(key, urls.map((u) => u.searchParams.get(key)).join(","));
  for (const [key, vars] of Object.entries(needs)) {
    if (vars.length) url.searchParams.set(key, vars.join(","));
    else url.searchParams.delete(key);
  }
  for (const key of DROPPED) url.searchParams.delete(key);
  // Commas as they are: the app sends them so, and an encoded one makes the address three times as long.
  return url.toString().replaceAll("%2C", ",");
}

export const baseUrl = (places: readonly Pick<Airport, "lat" | "lon">[]) => lean((lat, lon) => forecastUrl(lat, lon), places, BASE_NEEDS);
export const nbmUrl = (places: readonly Pick<Airport, "lat" | "lon">[]) => lean(blendUrl, places, BLEND_NEEDS);

/** The forecast as the app makes it (lib/api/open-meteo `fetchForecast`, lib/forecast-load `fetchMixed`). `around`: lib/valley `heightAround`. */
export function ourForecast(place: Pick<Airport, "lat" | "lon">, base: unknown, blend: unknown, blendBegan: number | null, now: number, around: number | "flat" | null): Forecast {
  const f = withDayChances({ ...parseForecast(base, now), us: in48States(place.lat, place.lon) });
  return runTooOld(blendBegan, now) ? f : mixUs(f, parseBlend(blend, now), undefined, valleyDepth(f.elevation, around));
}

const whole = (v: number) => Math.round(v) || 0;

/** Tomorrow to seven days ahead, as the page shows them. */
export function saidBy(f: Forecast, now: number): Said[] {
  const today = f.daily.time.reduce((k, t, i) => (t * 1000 <= now ? i : k), 0);
  return Array.from({ length: LEADS }, (_, i): Said => {
    const k = today + 1 + i;
    const [high, low, chance] = [f.daily.tMax[k], f.daily.tMin[k], f.daily.precipProbMax[k]];
    return high == null || low == null || chance == null ? null : [whole(cToF(high)), whole(cToF(low)), whole(chance)];
  });
}

/** One answer for each place, in their order. */
export function answers(raw: unknown, count: number): RawForecast[] {
  const list = (Array.isArray(raw) ? raw : [raw]) as RawForecast[];
  if (list.length !== count) throw new Error(`Open-Meteo answered for ${list.length} places instead of ${count}.`);
  return list;
}

export { BLEND_RUN_URL, parseBlendRun };
