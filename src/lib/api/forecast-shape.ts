/**
 * An Open-Meteo forecast: what is asked for, and its answer in the shape every page reads. No requests and no
 * packages in here: the Android background runner uses it too.
 */
import type { Opening } from "../opening";
import type { NowWord, Reported } from "../aviation/word";
import { trueNow } from "../feeds/true-time";
import type { Translator } from "../i18n/core";
import { sunAllDay } from "../weather/daylight";
import type { UnitPrefs } from "../weather/units";
import { FORECAST_URL, remap, type RawBlock, type Series } from "./open-meteo-basics";
import { qs } from "./qs";

export type { Series } from "./open-meteo-basics";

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
  /** `falls`: something falls now, whatever the 15 minutes have (lib/weather/now-word); `thunder`: at an airport too far off to be heard; `reported`: what an airport nearby has while nothing falls by the forecast: then nothing says that it's dry; `led`: puts the alert of the snow or ice that falls into what leads (lib/ice-there); `heat`: whose temperature it is, as a sentence, when an airport nearby moved the forecast's (lib/aviation/heat); `snowsOn`: and its snow is in the next hours too. */
  current: Record<CurrentKey, number | null> & { time: number; falls?: boolean; thunder?: NowWord["thunder"]; reported?: Reported; led?: <M extends { opening: Opening }>(model: M, now: number) => M; heat?: (say: { t: Translator; units: UnitPrefs }) => string; snowsOn?: true };
  hourly: Record<HourlyKey, Series> & { time: number[] };
  /** `precipProbMax`: the chance that it rains at some time of the day (lib/day-chance); outside the US the largest hourly one. */
  daily: Record<DailyKey, Series> & { time: number[] };
  minutely15: { time: number[]; precip: Series } | null;
  /** Where it came from (lib/forecast-sources), or who stands in for Open-Meteo: "nws", and in Canada "eccc"; absent means Open-Meteo's best match. */
  source?: string;
  /** When the model run behind it began (epoch ms), where the source says so: our own forecast. */
  run?: number;
  /** The hours' codes before the sky's took the place of unlikely ones (lib/day-chance): what a day is called goes by them, again and again as it passes. */
  codes?: Series;
  /** Up to when (epoch seconds) the hours are the source's own, where the days after have hours of another: Google's. */
  hoursTo?: number;
  /**
   * The hours' codes with their times, and now's, before snow that was too warm became rain (lib/weather/warm-snow): the Blend
   * may know better (lib/us-mix, which drops it). Only the best match's in the lower 48 has it.
   */
  unthawed?: { time: number[]; hours: Series; now?: number | null };
  /** NOAA's National Blend is mixed in (lib/us-mix). */
  mixed?: true;
  /** Its temperatures alone have the Blend mixed in: Canada (lib/canada-mix). */
  blended?: true;
  /** With that: the best match's own hourly temperatures (lib/cold). */
  bare?: Series;
  /** How deep the place lies below the land around it (lib/valley), kept for the Android background script. */
  deep?: number;
  /** Whether the place asked for is in the 48 states (lib/us-outline). `lat` and `lon` are the middle of its grid square, which may lie over the border or at sea. */
  us?: boolean;
  /** With "eccc": the city it's for, how far that is from the place, and its page. */
  city?: { name: string; nameFr?: string; km: number; url: string };
  /** Why the chosen source couldn't be used, when it fell back to the best match. */
  notice?: string;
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
export function parseForecast(input: unknown, fetchedAt = trueNow()): Forecast {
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
  const daily = { time: dTime, ...remap(raw.daily, DAILY_VARS, dTime.length) };
  // Open-Meteo has midnight as sunrise and sunset where the sun stays down or up all day.
  dTime.forEach((_, d) => {
    const [rise, set] = [daily.sunrise[d], daily.sunset[d]];
    const all = sunAllDay(rise == null || set == null ? daily.daylight[d] : set - rise);
    if (!all) return;
    daily.sunrise[d] = daily.sunset[d] = null;
    daily.daylight[d] = all === "up" ? 86_400 : 0;
  });
  return {
    lat: raw.latitude,
    lon: raw.longitude,
    elevation: raw.elevation,
    timezone: raw.timezone,
    utcOffsetSeconds: raw.utc_offset_seconds,
    fetchedAt,
    current,
    hourly: { time: hTime, ...remap(raw.hourly, HOURLY_VARS, hTime.length) },
    daily,
    minutely15:
      m && Array.isArray(m.time) && Array.isArray(m.precipitation)
        ? { time: m.time as number[], precip: m.precipitation as Series }
        : null,
  };
}

/** Where Open-Meteo itself looks for a square like the place among those around the nearest one. */
const FAR_M = 100;
/**
 * Whether the square an answer to `blendUrl` is for may not have the place's weather: it's open water (which has no
 * height), or more than 100 m above or below. It would bring its rain or snow, its wind and its highs along: a dam in
 * Oregon at 210 m got the snow of a slope at 434 m. `height`: the place's, when it's known.
 */
export const unlikePlace = (raw: unknown, height?: number | null) => {
  const ground = (raw as Partial<RawForecast> | null)?.elevation;
  return ground === 0 || (ground != null && height != null && Math.abs(ground - height) > FAR_M);
};

/**
 * An answer to `blendUrl`, with how high its grid square lies: its temperatures are the square's own (lib/us-mix moves them).
 * `land`: the answer to `blendUrl(…, true)`, asked for where the first is `unlikePlace`. When that is another square, it's
 * the one taken, without a height, as its temperatures are moved already.
 */
export function parseBlend(input: unknown, fetchedAt = trueNow(), land?: unknown): Pick<Forecast, "hourly" | "daily"> & { ground?: number } {
  const [own, other] = [input, land] as Partial<RawForecast>[];
  if (other && (other.latitude !== own!.latitude || other.longitude !== own!.longitude)) {
    const { hourly, daily } = parseForecast(land, fetchedAt);
    return { hourly, daily };
  }
  const { hourly, daily, elevation } = parseForecast(input, fetchedAt);
  // Without it, nobody could say how far the highs have to be moved.
  if (typeof elevation !== "number" || !Number.isFinite(elevation)) throw new Error("The National Blend came without its height.");
  return { hourly, daily, ground: elevation };
}

/** What the National Blend adds to the best match in the contiguous US (lib/us-mix): about 4 KB. */
const BLEND_HOURLY = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "apparent_temperature", "precipitation", "precipitation_probability", "snowfall", "weather_code", "wind_speed_10m", "wind_gusts_10m"] as const;

/** `land`: a square like the place, on land, moved to its height: Open-Meteo's own way. */
export const blendUrl = (lat: number, lon: number, land = false) =>
  `${FORECAST_URL}?${qs({
    models: "ncep_nbm_conus",
    // The nearest grid square as it is, not moved to the place's height: that is wrong at night.
    ...(!land && { elevation: "nan" }),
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

/** Which run that is: Open-Meteo's own note about the model, about 1 KB. */
export const BLEND_RUN_URL = "https://api.open-meteo.com/data/ncep_nbm_conus/static/meta.json";
export function parseBlendRun(raw: unknown): number | null {
  const s = (raw as { last_run_initialisation_time?: unknown } | null)?.last_run_initialisation_time;
  return typeof s === "number" && Number.isFinite(s) ? s * 1000 : null;
}
