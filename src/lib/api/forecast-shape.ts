/**
 * An Open-Meteo forecast: what is asked for, and its answer in the shape every page reads. No requests and no
 * packages in here, so the live stream's jobs, which run without the app's packages, can use it too.
 */
import { qs } from "./qs";

export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

export type Series = (number | null)[];

const HOURLY_VARS = {
  temperature_2m: "temp",
  relative_humidity_2m: "rh",
  dew_point_2m: "dewPoint",
  apparent_temperature: "feelsLike",
  precipitation_probability: "precipProb",
  precipitation: "precip",
  snowfall: "snowfall",
  weather_code: "code",
  pressure_msl: "pressureMsl",
  surface_pressure: "surfacePressure",
  cloud_cover: "cloud",
  cloud_cover_low: "cloudLow",
  cloud_cover_mid: "cloudMid",
  cloud_cover_high: "cloudHigh",
  visibility: "visibility",
  wind_speed_10m: "wind10",
  wind_speed_80m: "wind80",
  wind_speed_120m: "wind120",
  wind_speed_180m: "wind180",
  wind_direction_10m: "dir10",
  wind_direction_80m: "dir80",
  wind_direction_120m: "dir120",
  wind_direction_180m: "dir180",
  wind_gusts_10m: "gust10",
  uv_index: "uv",
  is_day: "isDay",
  cape: "cape",
} as const;

const DAILY_VARS = {
  weather_code: "code",
  temperature_2m_max: "tMax",
  temperature_2m_min: "tMin",
  sunrise: "sunrise",
  sunset: "sunset",
  uv_index_max: "uvMax",
  precipitation_sum: "precipSum",
  precipitation_probability_max: "precipProbMax",
  wind_speed_10m_max: "windMax",
  wind_gusts_10m_max: "gustMax",
  wind_direction_10m_dominant: "windDir",
  daylight_duration: "daylight",
} as const;

const CURRENT_VARS = {
  temperature_2m: "temp",
  relative_humidity_2m: "rh",
  apparent_temperature: "feelsLike",
  is_day: "isDay",
  precipitation: "precip",
  weather_code: "code",
  cloud_cover: "cloud",
  pressure_msl: "pressureMsl",
  surface_pressure: "surfacePressure",
  wind_speed_10m: "windSpeed",
  wind_direction_10m: "windDir",
  wind_gusts_10m: "windGust",
} as const;

/** Variables present on every model — used for the degraded retry. */
const CORE_HOURLY = [
  "temperature_2m",
  "relative_humidity_2m",
  "dew_point_2m",
  "apparent_temperature",
  "precipitation_probability",
  "precipitation",
  "weather_code",
  "pressure_msl",
  "surface_pressure",
  "cloud_cover",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "is_day",
] as const;

type HourlyKey = (typeof HOURLY_VARS)[keyof typeof HOURLY_VARS];
type DailyKey = (typeof DAILY_VARS)[keyof typeof DAILY_VARS];
type CurrentKey = (typeof CURRENT_VARS)[keyof typeof CURRENT_VARS];

export interface Forecast {
  lat: number;
  lon: number;
  elevation: number;
  timezone: string;
  utcOffsetSeconds: number;
  fetchedAt: number;
  /** Epoch seconds of the observation-time model snapshot. */
  current: Record<CurrentKey, number | null> & { time: number };
  hourly: Record<HourlyKey, Series> & { time: number[] };
  /** `precipProbMax`: the chance that it rains at some time of the day (lib/day-chance); outside the US the largest hourly one. */
  daily: Record<DailyKey, Series> & { time: number[] };
  minutely15: { time: number[]; precip: Series } | null;
  /** Where it came from (lib/forecast-sources), or "nws" where that stands in for Open-Meteo; absent means Open-Meteo's best match. */
  source?: string;
  /** NOAA's National Blend is mixed in (lib/us-mix), or in Europe ECMWF's models and ICON (lib/eu-mix). */
  mixed?: true | "europe";
  /** Whether the place asked for is in the 48 states (lib/us-outline). `lat` and `lon` are the middle of its grid square, which may lie over the border or at sea. */
  us?: boolean;
  /** Why the chosen source couldn't be used, when it fell back to the best match. */
  notice?: string;
}

export interface RawBlock {
  time: number[] | number;
  [k: string]: unknown;
}

export interface RawForecast {
  latitude: number;
  longitude: number;
  elevation: number;
  timezone: string;
  utc_offset_seconds: number;
  current?: RawBlock;
  hourly?: RawBlock;
  daily?: RawBlock;
  minutely_15?: RawBlock;
}

export function remap<K extends string>(block: RawBlock | undefined, vars: Record<string, K>, length: number) {
  const out = {} as Record<K, Series>;
  for (const [api, key] of Object.entries(vars)) {
    const v = block?.[api];
    out[key] = Array.isArray(v) ? (v as Series) : new Array<null>(length).fill(null);
  }
  return out;
}

/**
 * Forecast request URL. `core` asks only for variables every model has
 * (the retry after a 400 for an unsupported variable).
 */
export function forecastUrl(lat: number, lon: number, variant: "full" | "core" = "full", model: string | null = null) {
  const base = {
    ...(model && { models: model }),
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    wind_speed_unit: "ms",
    past_days: 1,
    forecast_days: 10,
    current: Object.keys(CURRENT_VARS),
    daily: Object.keys(DAILY_VARS),
  };
  return variant === "core"
    ? `${FORECAST_URL}?${qs({ ...base, hourly: CORE_HOURLY })}`
    : `${FORECAST_URL}?${qs({ ...base, hourly: Object.keys(HOURLY_VARS), minutely_15: "precipitation", forecast_minutely_15: 12, past_minutely_15: 0 })}`;
}

/** Normalise a raw Open-Meteo forecast response (pure; also used by the Android background runner). */
export function parseForecast(input: unknown, fetchedAt = Date.now()): Forecast {
  const raw = input as RawForecast;
  const hTime = (raw.hourly?.time as number[]) ?? [];
  const dTime = (raw.daily?.time as number[]) ?? [];
  const current = {} as Forecast["current"];
  for (const [api, key] of Object.entries(CURRENT_VARS)) {
    const v = raw.current?.[api];
    current[key] = typeof v === "number" ? v : null;
  }
  current.time = (raw.current?.time as number) ?? Math.floor(fetchedAt / 1000);

  const m = raw.minutely_15;
  return {
    lat: raw.latitude,
    lon: raw.longitude,
    elevation: raw.elevation,
    timezone: raw.timezone,
    utcOffsetSeconds: raw.utc_offset_seconds,
    fetchedAt,
    current,
    hourly: { time: hTime, ...remap(raw.hourly, HOURLY_VARS, hTime.length) },
    daily: { time: dTime, ...remap(raw.daily, DAILY_VARS, dTime.length) },
    minutely15:
      m && Array.isArray(m.time) && Array.isArray(m.precipitation)
        ? { time: m.time as number[], precip: m.precipitation as Series }
        : null,
  };
}

/** What the National Blend adds to the best match in the contiguous US (lib/us-mix): about 4 KB. */
const BLEND_HOURLY = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "apparent_temperature", "precipitation", "precipitation_probability", "snowfall", "weather_code", "wind_speed_10m", "wind_gusts_10m"] as const;

export const blendUrl = (lat: number, lon: number) =>
  `${FORECAST_URL}?${qs({
    models: "ncep_nbm_conus",
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    wind_speed_unit: "ms",
    past_days: 1,
    forecast_days: 10,
    hourly: BLEND_HOURLY,
    daily: "weather_code",
  })}`;

/** ECMWF's IFS and AIFS and Germany's ICON for a place in Europe (lib/eu-mix), on the same hours as the forecast. */
export const europeUrl = (lat: number, lon: number, models: readonly string[]) =>
  `${FORECAST_URL}?${qs({
    models,
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    past_days: 1,
    forecast_days: 10,
    hourly: "temperature_2m",
  })}`;

/** Which run that is: Open-Meteo's own note about the model, about 1 KB. */
export const BLEND_RUN_URL = "https://api.open-meteo.com/data/ncep_nbm_conus/static/meta.json";
export function parseBlendRun(raw: unknown): number | null {
  const s = (raw as { last_run_initialisation_time?: unknown } | null)?.last_run_initialisation_time;
  return typeof s === "number" && Number.isFinite(s) ? s * 1000 : null;
}
