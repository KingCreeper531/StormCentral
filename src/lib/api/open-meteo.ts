/**
 * Open-Meteo clients (forecast, air quality, geocoding). Called directly from
 * the browser: the API is CORS-enabled, free, and per-IP rate limits mean
 * each user spends their own quota rather than a shared server key's.
 *
 * Responses are kept columnar (struct-of-arrays) exactly as delivered — every
 * mode reads the same normalised forecast, so switching modes never refetches.
 */
import { trueNow } from "../feeds/true-time";
import type { BBox, LatLon } from "../geo";
import { latFromMercatorY, mercatorY } from "../geo";
import { BLEND_RUN_URL, blendUrl, FORECAST_URL, forecastUrl, parseBlendRun, parseForecast, remap, type Forecast, type RawBlock, type RawForecast, type Series } from "./forecast-shape";
import { getJson, HttpError, isTimeout, qs } from "./http";
import { inTime } from "../in-time";
import { in48, knownIn48 } from "../us-outline";
import { type BdcPlace, placeLabel } from "../place-name";

export { blendUrl, forecastUrl, parseBlend, parseForecast, type Forecast } from "./forecast-shape";

const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
/** Our own place search and names. Only who searches or shares a position needs them. */
const ours = () => import("../place-search/client");
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

/** What picking a new place talks to besides our own server: its forecast. Not with URL, which Android's background runner lacks. */
export const PLACE_HOSTS = [FORECAST_URL].map((u) => u.split("/", 3).join("/"));

/** Shorter than the wait before another source is asked (forecast-load, `OTHER_MS`): the forecast is here by then. */
const DAY_CODE_MS = 1_500;
/** Works the days out from their hours. Only Daily shows them, and does it anew itself: Radar opens without waiting for that code. */
const dayCode = inTime(() => import("../day-chance"), DAY_CODE_MS);

/** `model`: one Open-Meteo model ("ecmwf_ifs025") instead of the best-match blend. `cache`: as in fetch(). */
export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal, model: string | null = null, cache?: RequestCache): Promise<Forecast> {
  let raw: RawForecast;
  const days = dayCode();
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
  return (await days)?.withDayChances(f, model) ?? f;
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

export function recentPrecipUrl(lat: number, lon: number) {
  return `${FORECAST_URL}?${qs({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    past_days: 31,
    forecast_days: 3,
    hourly: "precipitation",
    daily: ["precipitation_sum", "snowfall_sum"],
  })}`;
}

export function parseRecentPrecip(input: unknown, fetchedAt = trueNow()): RecentPrecip {
  const raw = input as { timezone: string; hourly?: RawBlock; daily?: RawBlock };
  const hTime = (raw.hourly?.time as number[]) ?? [];
  const dTime = (raw.daily?.time as number[]) ?? [];
  const h = remap(raw.hourly, { precipitation: "precip" } as const, hTime.length);
  const d = remap(raw.daily, { precipitation_sum: "precip", snowfall_sum: "snow" } as const, dTime.length);
  return { timezone: raw.timezone, fetchedAt, hourly: { time: hTime, precip: h.precip }, daily: { time: dTime, precip: d.precip, snow: d.snow } };
}

export async function fetchRecentPrecip(lat: number, lon: number, signal?: AbortSignal): Promise<RecentPrecip> {
  return parseRecentPrecip(await getJson(recentPrecipUrl(lat, lon), { signal }));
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

/**
 * Samples a model field on a grid evenly spaced in *Web-Mercator* space, so
 * the resulting image drapes onto the map without vertical distortion.
 * One multi-location request covers the whole grid.
 */
export async function fetchAirGrid(
  bbox: BBox,
  variable: GridVariable,
  cols = 12,
  rows = 9,
  signal?: AbortSignal,
): Promise<ValueGrid> {
  // Zoomed far out, the view runs past ±180° longitude and the Mercator limit:
  // the API rejects those points, and an overlay placed there breaks map rendering.
  bbox = {
    west: Math.max(-180, Math.min(180, bbox.west)),
    east: Math.max(-180, Math.min(180, bbox.east)),
    north: Math.max(-84, Math.min(84, bbox.north)),
    south: Math.max(-84, Math.min(84, bbox.south)),
  };
  if (bbox.east <= bbox.west || bbox.north <= bbox.south) bbox = { west: -180, east: 180, north: 84, south: -84 };
  const yN = mercatorY(bbox.north);
  const yS = mercatorY(bbox.south);
  const lats: number[] = [];
  const lons: number[] = [];
  for (let r = 0; r < rows; r++) {
    const lat = latFromMercatorY(yN + ((yS - yN) * (r + 0.5)) / rows);
    for (let c = 0; c < cols; c++) {
      lats.push(+lat.toFixed(3));
      lons.push(+(bbox.west + ((bbox.east - bbox.west) * (c + 0.5)) / cols).toFixed(3));
    }
  }
  const raw = await getJson<{ current?: Record<string, number | null> }[] | { current?: Record<string, number | null> }>(
    `${AIR_URL}?${qs({ latitude: lats, longitude: lons, current: variable, timezone: "GMT" })}`,
    { signal, timeoutMs: 20_000 },
  );
  const list = Array.isArray(raw) ? raw : [raw];
  const values = new Float32Array(cols * rows).fill(Number.NaN);
  list.forEach((r, i) => {
    const v = r.current?.[variable];
    if (typeof v === "number") values[i] = v;
  });
  return { bbox, cols, rows, values, variable };
}

// ─── Geocoding ──────────────────────────────────────────────────────────────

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

/**
 * Places by name: from our own list (lib/place-search), those near `near` first. When that doesn't answer or knows
 * nothing by the name (a postcode abroad), Open-Meteo's search is asked, which only gets the words.
 */
export async function searchPlaces(query: string, signal?: AbortSignal, near?: LatLon): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  let own: Place[] | null = null;
  try {
    own = await (await ours()).ownPlaces(q, near, signal);
    if (own.length) return own;
  } catch {
    signal?.throwIfAborted();
  }
  try {
    return await searchOpenMeteo(q, signal);
  } catch (err) {
    // Our own answer stands: there is no such place.
    if (own && !signal?.aborted) return own;
    throw err;
  }
}

async function searchOpenMeteo(q: string, signal?: AbortSignal): Promise<Place[]> {
  const raw = await getJson<{
    results?: {
      id: number;
      name: string;
      admin1?: string;
      country?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
    }[];
  }>(`${GEOCODE_URL}?${qs({ name: q, count: 8, language: "en", format: "json" })}`, { signal });
  return (raw.results ?? []).map((r) => ({
    id: String(r.id),
    name: r.name,
    region: r.admin1 ?? "",
    country: r.country ?? "",
    countryCode: r.country_code ?? "",
    lat: r.latitude,
    lon: r.longitude,
  }));
}

/**
 * The name of a position, e.g. "Norman, OK" or "3 mi N of Norman, OK". From our own outlines, without telling anybody
 * where it is; only when those can't be had, from BigDataCloud's free client endpoint, which is told it to about a
 * kilometre. Fails when our server is only slow: then nobody else is asked. `forReader`: with distances in their unit and
 * language.
 */
export async function reverseGeocode(lat: number, lon: number, signal?: AbortSignal, forReader = false): Promise<string> {
  const own = await ours().then((o) => o.ownName({ lat, lon }, forReader)).catch((err) => {
    if (isTimeout(err)) throw err;
    return null;
  });
  signal?.throwIfAborted();
  if (own) return own;
  const r = await getJson<BdcPlace>(`https://api.bigdatacloud.net/data/reverse-geocode-client?${qs({ latitude: lat.toFixed(2), longitude: lon.toFixed(2), localityLanguage: "en" })}`, {
    signal,
    timeoutMs: 8000,
  });
  return placeLabel(r);
}

/** The next 3 hours of 15-minute precipitation and the air temperature, for rain-soon alerts (small and quick). */
export async function fetchNowcast(lat: number, lon: number, signal?: AbortSignal): Promise<{ times: number[]; precip: (number | null)[]; tempC: number | null }> {
  const r = await getJson<{ minutely_15?: { time?: number[]; precipitation?: (number | null)[] }; current?: { temperature_2m?: number } }>(
    `${FORECAST_URL}?${qs({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), minutely_15: "precipitation", forecast_minutely_15: 13, past_minutely_15: 1, current: "temperature_2m", timeformat: "unixtime", timezone: "auto" })}`,
    { signal, timeoutMs: 10_000 },
  );
  return { times: r.minutely_15?.time ?? [], precip: r.minutely_15?.precipitation ?? [], tempC: typeof r.current?.temperature_2m === "number" ? r.current.temperature_2m : null };
}
