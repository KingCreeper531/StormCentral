import "server-only";

/**
 * Whether what our own forecast says can be weather at all, before it reaches a page. A damaged file, or somebody on the
 * second server (workers.ts), can make numbers of the right shape. What isn't possible in the 48 states, or doesn't
 * change from hour to hour, isn't handed on: then the page has Open-Meteo or the National Weather Service. A forecast
 * that is only wrong passes; nothing here can tell.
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

type Block = Record<string, unknown> & { time?: unknown };
/** Each list as long as the times, which go forward, and every value possible. */
function possible(block: unknown, least: number): block is Record<string, number[]> {
  const b = block as Block | null;
  const time = b?.time;
  if (!b || !Array.isArray(time) || time.length < least) return false;
  if (!time.every((t, i) => typeof t === "number" && Number.isFinite(t) && (i === 0 || t > (time[i - 1] as number)))) return false;
  return Object.entries(b).every(([key, list]) => key === "time" || !(key in LIMITS) || (Array.isArray(list) && list.length === time.length && list.every((v) => within(key, v))));
}
/** Two days without a tenth of a degree between the warmest and the coldest hour. */
const stuck = (temps: readonly (number | null)[]) => {
  const known = temps.filter((v) => v !== null);
  return known.length >= 48 && Math.max(...known) - Math.min(...known) < 0.1;
};

/** Our forecast for a place (`Forecast` in lib/api/forecast-shape). */
export function plausibleForecast(raw: unknown, lat: number, lon: number): boolean {
  const f = raw as { lat?: unknown; lon?: unknown; hourly?: unknown; daily?: unknown; current?: unknown } | null;
  if (!f || !possible(f.hourly, 24) || !possible(f.daily, 1)) return false;
  // Of the place that was asked for.
  if (typeof f.lat !== "number" || typeof f.lon !== "number" || Math.abs(f.lat - lat) > 0.5 || Math.abs(f.lon - lon) > 0.5) return false;
  if (!Object.entries((f.current ?? {}) as object).every(([key, v]) => !(key in LIMITS) || within(key, v))) return false;
  return Array.isArray(f.hourly.temp) && !stuck(f.hourly.temp);
}

/** The weather on a drive (`DriveAnswer` in lib/drive/answer). */
export function plausibleDrive(weather: { kinds: unknown; temp: unknown }, places: number): boolean {
  const { kinds, temp } = weather;
  if (!Array.isArray(temp) || temp.length !== places || !temp.every((v) => within("temp", v))) return false;
  return Array.isArray(kinds) && kinds.every((row) => Array.isArray(row) && row.length === places && row.every((v) => Number.isInteger(v)));
}
