import "server-only";
import type { Forecast } from "@/lib/api/forecast-shape";
import { DEPARTURES, type DriveAnswer } from "@/lib/drive/answer";
import { CLOSURES } from "@/lib/drive/closures";

/**
 * What the workers (workers.ts) may say. A damaged file, or somebody on the second server, can send anything. So nothing
 * is handed on but the fields the app knows, each of its kind, and numbers that can be weather at all: what isn't possible in the 48 states, or doesn't
 * change from hour to hour, isn't. Then the page has Open-Meteo or the National Weather Service. A forecast that is only
 * wrong passes; nothing here can tell.
 *
 * The limits lie well outside the country's records: -57 °C (Rogers Pass) and 56.7 (Death Valley), 305 mm of rain in 42
 * minutes (Holt, Missouri), 1,262 mm in a day (Kauai), a gust of 103 m/s (Mount Washington).
 */
const LIMITS: Record<string, readonly [least: number, most: number]> = {
  temp: [-65, 62],
  tMax: [-65, 62],
  tMin: [-65, 62],
  dewPoint: [-80, 42],
  feelsLike: [-100, 85],
  rh: [0, 100],
  cloud: [0, 100],
  precipProb: [0, 100],
  precipProbMax: [0, 100],
  precip: [0, 450],
  precipSum: [0, 1_500],
  snowfall: [0, 50],
  code: [0, 99],
  wind10: [0, 115],
  windMax: [0, 115],
  windSpeed: [0, 115],
  gust10: [0, 130],
  gustMax: [0, 130],
  windGust: [0, 130],
  uv: [0, 20],
  uvMax: [0, 20],
  pressureMsl: [860, 1_090],
};
/** Rounding makes 100.0001 % of a hundred. */
const SLACK = 0.01;

const within = (key: string, v: unknown): boolean => {
  if (v === null || v === undefined) return true;
  if (typeof v !== "number" || !Number.isFinite(v)) return false;
  const limit = LIMITS[key];
  return !limit || (v >= limit[0] - SLACK && v <= limit[1] + SLACK);
};

type Row = Record<string, unknown>;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const row = (v: unknown): Row => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Row) : {});
/** So many hours at most: a list without an end isn't a forecast. */
const LONGEST = 1_000;
const isZone = (v: unknown): v is string => {
  try {
    return typeof v === "string" && v.length < 60 && !!new Intl.DateTimeFormat("en", { timeZone: v });
  } catch {
    return false;
  }
};

const HOURLY = ["temp", "rh", "dewPoint", "feelsLike", "precipProb", "precip", "snowfall", "code", "pressureMsl", "surfacePressure", "cloud", "cloudLow", "cloudMid", "cloudHigh", "visibility", "wind10", "wind80", "wind120", "wind180", "dir10", "dir80", "dir120", "dir180", "gust10", "uv", "isDay", "cape"] as const;
const DAILY = ["code", "tMax", "tMin", "sunrise", "sunset", "uvMax", "precipSum", "precipProbMax", "windMax", "gustMax", "windDir", "daylight"] as const;
const CURRENT = ["temp", "rh", "feelsLike", "isDay", "precip", "code", "cloud", "pressureMsl", "surfacePressure", "windSpeed", "windDir", "windGust"] as const;

/** The lists named in `keys`, each as long as the times, which go forward, and every value possible; or null. */
function lists(block: unknown, keys: readonly string[], least: number): Record<string, (number | null)[]> | null {
  const b = row(block);
  const { time } = b;
  if (!Array.isArray(time) || time.length < least || time.length > LONGEST) return null;
  if (!time.every((t, i) => isNumber(t) && (i === 0 || t > (time[i - 1] as number)))) return null;
  const out: Record<string, (number | null)[]> = { time };
  for (const key of keys) {
    const list = b[key];
    if (!Array.isArray(list) || list.length !== time.length || !list.every((v) => within(key, v))) return null;
    out[key] = list as (number | null)[];
  }
  return out;
}
/** Two days without a tenth of a degree between the warmest and the coldest hour. */
const stuck = (temps: readonly (number | null)[]) => {
  const known = temps.filter((v) => v !== null);
  return known.length >= 48 && Math.max(...known) - Math.min(...known) < 0.1;
};

/** Our forecast for a place, only with what the app knows (`Forecast` in lib/api/forecast-shape); null when it can't be one. */
export function forecastFrom(raw: unknown, lat: number, lon: number): Forecast | null {
  const f = row(raw);
  const [hourly, daily] = [lists(f.hourly, HOURLY, 24), lists(f.daily, DAILY, 1)];
  if (!hourly || !daily || stuck(hourly.temp!) || f.source !== "own" || !isNumber(f.run)) return null;
  // Of the place that was asked for.
  if (!isNumber(f.lat) || !isNumber(f.lon) || Math.abs(f.lat - lat) > 0.5 || Math.abs(f.lon - lon) > 0.5) return null;
  if (!isZone(f.timezone) || !isNumber(f.elevation) || !isNumber(f.utcOffsetSeconds) || Math.abs(f.utcOffsetSeconds) > 64_800 || !isNumber(f.fetchedAt)) return null;
  const now = row(f.current);
  if (!isNumber(now.time) || !CURRENT.every((key) => within(key, now[key]))) return null;
  const codes = lists({ time: hourly.time, code: f.codes }, ["code"], 1)?.code;
  const current = Object.fromEntries([["time", now.time], ...CURRENT.map((key) => [key, now[key] ?? null])]) as Forecast["current"];
  return { lat: f.lat, lon: f.lon, us: true, elevation: f.elevation, timezone: f.timezone, utcOffsetSeconds: f.utcOffsetSeconds, fetchedAt: f.fetchedAt, current, hourly: hourly as unknown as Forecast["hourly"], daily: daily as unknown as Forecast["daily"], minutely15: null, source: "own", run: f.run, ...(codes && { codes }) };
}

/** A highway's name ("I 80", "US 101 ALT") is short; nothing else is shown in its place. */
const isRoad = (v: unknown) => typeof v === "string" && /^[\w .;/-]{0,60}$/.test(v);
const NAMES: ReadonlySet<string> = new Set(CLOSURES.map((c) => c.name));

/** A drive (`DriveAnswer`), only with what the app knows; null when it isn't one. Without its weather when that isn't possible or too old (`recent`). */
export function driveFrom(raw: unknown, recent: (run: unknown) => boolean): DriveAnswer | null {
  const d = row(raw);
  const { line, places, roads, off } = d;
  const rows = (v: unknown, length: number, most: number, good: (v: unknown[]) => boolean): v is unknown[][] => Array.isArray(v) && v.length <= most && v.every((r) => Array.isArray(r) && r.length === length && good(r));
  if (!isNumber(d.seconds) || !isNumber(d.km) || d.seconds < 0 || d.km < 0) return null;
  if (!rows(line, 4, 50_000, (p) => p.every(isNumber) && Math.abs(p[0] as number) <= 90 && Math.abs(p[1] as number) <= 180) || line.length < 2) return null;
  if (!rows(roads, 2, 5_000, ([ref, km]) => isRoad(ref) && isNumber(km)) || !rows([off], 2, 1, (o) => o.every(isNumber))) return null;
  if (!Array.isArray(places) || !places.length || places.length > 300 || !places.every((p) => Number.isInteger(row(p).at) && line[row(p).at as number] !== undefined && isZone(row(p).zone))) return null;
  const w = row(d.weather);
  const fits =
    recent(w.run) && Array.isArray(w.temp) && w.temp.length === places.length && w.temp.every((v) => within("temp", v)) &&
    rows(w.kinds, places.length, DEPARTURES, (r) => r.every((v) => Number.isInteger(v))) && w.kinds.length === DEPARTURES;
  return {
    seconds: d.seconds,
    km: d.km,
    roads: roads as DriveAnswer["roads"],
    off: off as DriveAnswer["off"],
    line: line as DriveAnswer["line"],
    around: Array.isArray(d.around) ? d.around.filter((n): n is string => typeof n === "string" && NAMES.has(n)) : [],
    places: places.map((p) => ({ at: row(p).at as number, zone: row(p).zone as string })),
    weather: fits ? { run: w.run as number, kinds: w.kinds as number[][], temp: (w.temp as (number | null)[]).map((v) => v ?? null) } : null,
  };
}

const isTime = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v);
/** The log of hours (forecast-server/log.ts): when, the run in use, its age in hours. Lines that are something else are left out. */
export const hoursFrom = (raw: unknown): [at: string, run: string | null, ageHours: number | null][] =>
  (Array.isArray(row(raw).hours) ? (row(raw).hours as unknown[]) : []).slice(-2_000).flatMap((h) => (Array.isArray(h) && isTime(h[0]) ? [[h[0], isTime(h[1]) ? h[1] : null, isNumber(h[2]) ? h[2] : null] as [string, string | null, number | null]] : []));
