/**
 * Open-Meteo clients (forecast, air quality). Called directly from
 * the browser: the API is CORS-enabled, free, and per-IP rate limits mean
 * each user spends their own quota rather than a shared server key's.
 *
 * Responses are kept columnar (struct-of-arrays) exactly as delivered — every
 * mode reads the same normalised forecast, so switching modes never refetches.
 */
import { trueNow } from "../feeds/true-time";
import { withDayChances } from "../day-chance";
import type { BBox } from "../geo";
import { BLEND_RUN_URL, blendUrl, forecastUrl, parseBlendRun, parseForecast, type Forecast, type RawForecast } from "./forecast-shape";
import { getJson, HttpError, qs } from "./http";
import { AIR_URL, remap, type RawBlock, type Series } from "./open-meteo-basics";
import { in48, knownIn48 } from "../us-outline";

export { blendUrl, forecastUrl, parseBlend, parseForecast, type Forecast } from "./forecast-shape";


/** `model`: one Open-Meteo model ("ecmwf_ifs025") instead of the best-match blend. `cache`: as in fetch(). */
export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal, model: string | null = null, cache?: RequestCache): Promise<Forecast> {
  let raw: RawForecast;
  in48(lat, lon); // gets the outline on its way beside the forecast, where it takes that
  try {
    raw = await getJson<RawForecast>(forecastUrl(lat, lon, "full", model), { signal, cache });
  } catch (err) {
    // A 400 means a variable/parameter isn't supported for this point —
    // degrade to the universally available core set instead of failing.
    if (!(err instanceof HttpError) || err.status !== 400) throw err;
    raw = await getJson<RawForecast>(forecastUrl(lat, lon, "core", model), { signal, cache });
  }
  const f = { ...parseForecast(raw), us: await knownIn48(lat, lon) };
  return withDayChances(f, model);
}

/** The National Blend's answer as it comes, for `parseBlend`. `land`: see `blendUrl`. */
export const fetchBlend = (lat: number, lon: number, land: boolean, signal?: AbortSignal, cache?: RequestCache) => getJson<RawForecast>(blendUrl(lat, lon, land), { signal, timeoutMs: 15_000, cache });

/** When the National Blend's newest run at Open-Meteo began (epoch ms). */
export async function fetchBlendRun(signal?: AbortSignal): Promise<number | null> {
  return parseBlendRun(await getJson(BLEND_RUN_URL, { signal, timeoutMs: 15_000 }));
}

// ─── Recent rainfall ────────────────────────────────────────────────────────

/** Hourly and daily precipitation for the last 31 days and the next 3 (model analysis, not gauges). */
export interface RecentPrecip {
  timezone: string;
  fetchedAt: number;
  /** Epoch seconds; each value is the total for the hour *ending* at that time. */
  hourly: { time: number[]; precip: Series };
  /** Epoch seconds of local midnight. */
  daily: { time: number[]; precip: Series; snow: Series };
}

// ─── Air quality ────────────────────────────────────────────────────────────

const AIR_HOURLY = {
  us_aqi: "usAqi",
  european_aqi: "euAqi",
  pm2_5: "pm25",
  pm10: "pm10",
  ozone: "o3",
  nitrogen_dioxide: "no2",
  sulphur_dioxide: "so2",
  carbon_monoxide: "co",
  uv_index: "uv",
  dust: "dust",
  aerosol_optical_depth: "aod",
  alder_pollen: "alder",
  birch_pollen: "birch",
  olive_pollen: "olive",
  grass_pollen: "grass",
  mugwort_pollen: "mugwort",
  ragweed_pollen: "ragweed",
} as const;

type AirKey = (typeof AIR_HOURLY)[keyof typeof AIR_HOURLY];

export interface AirQuality {
  timezone: string;
  fetchedAt: number;
  hourly: Record<AirKey, Series> & { time: number[] };
}

export function airQualityUrl(lat: number, lon: number) {
  return `${AIR_URL}?${qs({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    past_days: 1,
    forecast_days: 5,
    hourly: Object.keys(AIR_HOURLY),
  })}`;
}

/** Normalise a raw air-quality response (pure; also used by the Android background runner). */
export function parseAirQuality(input: unknown, fetchedAt = trueNow()): AirQuality {
  const raw = input as { timezone: string; hourly?: RawBlock };
  const time = (raw.hourly?.time as number[]) ?? [];
  return { timezone: raw.timezone, fetchedAt, hourly: { time, ...remap(raw.hourly, AIR_HOURLY, time.length) } };
}

export async function fetchAirQuality(lat: number, lon: number, signal?: AbortSignal): Promise<AirQuality> {
  return parseAirQuality(await getJson(airQualityUrl(lat, lon), { signal }));
}

export type GridVariable = "us_aqi" | "pm2_5";

export interface ValueGrid {
  bbox: BBox;
  cols: number;
  rows: number;
  /** Row-major from north-west; NaN where missing. */
  values: Float32Array;
  variable: GridVariable;
}


export interface Place {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  /** A town beside it, where the rest doesn't tell it from another in the list. */
  beside?: string;
}
