/**
 * Our forecast for many airports at once, by the app's own code. The app's whole request has about 50 figures, which
 * Open-Meteo counts as five calls; a high, a low and a chance of rain need nine of them, which is one.
 */
import { blendUrl, BLEND_RUN_URL, forecastUrl, parseBlend, parseBlendRun, parseForecast, unlikePlace, type Forecast, type RawForecast } from "../src/lib/api/forecast-shape";
import { withDayChances } from "../src/lib/day-chance";
import { LEADS, SAVED_LEADS, type Airport, type Said } from "../src/lib/forecast-record";
import { mixUs, runTooOld } from "../src/lib/us-mix";
import { haveOutline, in48 } from "../src/lib/us-outline";
import { insideOutline } from "../src/lib/us-outline-exact";
import { valleyDepth } from "../src/lib/valley";
import { cToF } from "../src/lib/weather/units";

haveOutline(insideOutline);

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
export const nbmUrl = (places: readonly Pick<Airport, "lat" | "lon">[], land?: boolean) => lean((lat, lon) => blendUrl(lat, lon, land), places, BLEND_NEEDS);

/** The forecast as the app makes it (lib/api/open-meteo `fetchForecast`, lib/forecast-load `fetchMixed`). `around`: lib/valley `heightAround`. `land`: see `parseBlend`. */
export function ourForecast(place: Pick<Airport, "lat" | "lon">, base: unknown, blend: unknown, blendBegan: number | null, now: number, around: number | "flat" | null, land?: unknown): Forecast {
  const f = withDayChances({ ...parseForecast(base, now), us: in48(place.lat, place.lon) === true });
  return runTooOld(blendBegan, now) ? f : mixUs(f, parseBlend(blend, now, land), undefined, valleyDepth(f.elevation, around));
}

const whole = (v: number) => Math.round(v) || 0;

/** Tomorrow to `leads` days ahead, as the page shows them. */
export function saidBy(f: Forecast, now: number, leads = LEADS): Said[] {
  const today = f.daily.time.reduce((k, t, i) => (t * 1000 <= now ? i : k), 0);
  return Array.from({ length: leads }, (_, i): Said => {
    const k = today + 1 + i;
    const [high, low, chance] = [f.daily.tMax[k], f.daily.tMin[k], f.daily.precipProbMax[k]];
    return high == null || low == null || chance == null ? null : [whole(cToF(high)), whole(cToF(low)), whole(chance)];
  });
}

/** Ours, as it's saved. Days 8 and 9 don't make a forecast alone: without them it counts as before, and without the others it's asked for again. */
export function oursToSave(f: Forecast, now: number): Said[] | null {
  const said = saidBy(f, now, SAVED_LEADS);
  return said.slice(0, LEADS).some(Boolean) ? said : null;
}

/** One answer for each place, in their order. */
export function answers(raw: unknown, count: number): RawForecast[] {
  const list = (Array.isArray(raw) ? raw : [raw]) as RawForecast[];
  if (list.length !== count) throw new Error(`Open-Meteo answered for ${list.length} places instead of ${count}.`);
  return list;
}

export { BLEND_RUN_URL, parseBlendRun, unlikePlace };
