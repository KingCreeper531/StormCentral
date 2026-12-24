/**
 * What the Blend is known to be off by, taken out again, with the HRRR and the GFS as second opinions. Fitted on 82 days
 * from December 2024 to December 2026 at 177 airports and chosen on 41 others (README.md). The same everywhere: nothing is fitted to a single place, because most places have no thermometer.
 */

/** The largest (or smallest) of a day's hours from each source, in °C or m/s; the HRRR's only where it has the whole day. */
export interface Day {
  /** The Blend's own high and low for the day; those of its hours where they aren't there. */
  ownHigh: number | null;
  ownLow: number | null;
  high: number;
  low: number;
  wind: number;
  gust: number;
  hrrr: { high: number; low: number; wind: number; gust: number } | null;
  /** The GFS's highest hour. */
  gfsHigh: number | null;
  /** 1 in the middle of January, -1 in the middle of July. */
  season: number;
}

export const seasonOf = (now: number) => Math.cos((((now - Date.UTC(new Date(now).getUTCFullYear(), 0, 15)) / 86_400_000) * 2 * Math.PI) / 365);

const F = (c: number) => c * 1.8 + 32;
const C = (f: number) => (f - 32) / 1.8;
const MPH = 2.23694;
const sum = (weights: readonly number[], values: readonly number[]) => weights.reduce((n, w, i) => n + w * values[i]!, 0);

/** By days ahead: today, 1, 2, 3, 4 and 5, 6 and 7, 8 on. Fitted in °F and mph. */
const row = <T>(rows: readonly T[], ahead: number) => rows[ahead <= 4 ? ahead : ahead === 5 ? 4 : ahead <= 7 ? 5 : 6]!;

/** A constant, the Blend's own high, its hours' highest, the GFS's, each degree that is colder than 25 °F, and the season. */
const HIGH = [[-0.003, 0.464, 0.464, 0.086, -0.012, 0.39], [0.251, 0.251, 0.661, 0.1, -0.065, 0.563], [-0.024, 0.286, 0.607, 0.122, -0.058, 0.731], [0.401, 0.385, 0.489, 0.134, -0.038, 0.757], [0.275, 0.52, 0.352, 0.134, 0, 0.799], [-0.143, 0.6, 0.342, 0.07, 0, 1.053], [-0.016, 0.624, 0.31, 0.08, 0, 1.541]] as const;
/** The same and the HRRR's highest, for today and tomorrow. */
const HIGH_HRRR = [[0.144, 0.34, 0.342, 0.055, -0.022, 0.47, 0.273], [0.298, 0.264, 0.473, 0.068, -0.072, 0.634, 0.205]] as const;
/** From the Blend alone: a constant, its own high, its hours' highest, the cold and the season. */
const HIGH_ALONE = [[-0.042, 0.507, 0.507, -0.006, 0.315], [0.135, 0.296, 0.717, -0.048, 0.513], [-0.187, 0.337, 0.679, -0.033, 0.679], [0.264, 0.427, 0.584, -0.009, 0.688], [0.298, 0.558, 0.447, 0, 0.676], [-0.221, 0.646, 0.367, 0, 0.997], [-0.231, 0.729, 0.286, 0, 1.479]] as const;
/** A constant, the Blend's own low and its hours' lowest; then the HRRR's, which helps for today only. */
const LOW = [[-0.74, 0.502, 0.502], [-2.087, 0.04, 0.978], [-2.292, 0.074, 0.946], [-2.069, 0.138, 0.877], [-2.633, 0.121, 0.903], [-2.051, 0.385, 0.633], [-1.263, 0.638, 0.369]] as const;
const LOW_HRRR = [-0.64, 0.379, 0.379, 0.244] as const;
/** A constant, the hours' strongest wind and their strongest gust; then the HRRR's. */
const WIND = [[5.777, 0.628, 0.241], [5.494, 0.68, 0.21], [5.397, 0.734, 0.195], [5.508, 0.681, 0.228], [5.236, 0.742, 0.221], [5.593, 0.667, 0.261], [5.31, 0.7, 0.275]] as const;
const WIND_HRRR = [[4.166, 0.598, -0.012, 0.364, 0.077], [3.939, 0.65, -0.014, 0.328, 0.062]] as const;
const GUST = [[8.651, 0.437, 0.693], [8.201, 0.501, 0.66], [7.653, 0.565, 0.672], [7.817, 0.522, 0.706], [7.979, 0.634, 0.643], [8.709, 0.508, 0.707], [8.697, 0.6, 0.679]] as const;
const GUST_HRRR = [[5.788, 0.37, 0.237, 0.593, 0.182], [5.274, 0.412, 0.238, 0.548, 0.173]] as const;

/** A day's high (°C). `ahead` in days from today. */
export function highOf(ahead: number, d: Day): number {
  const own = F(d.ownHigh ?? d.high);
  const cold = Math.max(0, 25 - own);
  if (d.gfsHigh == null) return C(sum(row(HIGH_ALONE, ahead), [1, own, F(d.high), cold, d.season]));
  const all = [1, own, F(d.high), F(d.gfsHigh), cold, d.season];
  return C(d.hrrr && ahead <= 1 ? sum(HIGH_HRRR[ahead]!, [...all, F(d.hrrr.high)]) : sum(row(HIGH, ahead), all));
}

export function lowOf(ahead: number, d: Day): number {
  const all = [1, F(d.ownLow ?? d.low), F(d.low)];
  return C(d.hrrr && ahead === 0 ? sum(LOW_HRRR, [...all, F(d.hrrr.low)]) : sum(row(LOW, ahead), all));
}

/** A day's strongest wind (m/s) over two minutes, as the Weather Service reports it: more than any of its hours on the hour. */
export const windOf = (ahead: number, d: Day) => blow(WIND, WIND_HRRR, ahead, d);
export const gustOf = (ahead: number, d: Day) => blow(GUST, GUST_HRRR, ahead, d);

function blow(rows: readonly (readonly number[])[], withHrrr: readonly (readonly number[])[], ahead: number, d: Day): number {
  const own = [1, d.wind * MPH, d.gust * MPH];
  return (d.hrrr && ahead <= 1 ? sum(withHrrr[ahead]!, [...own, d.hrrr.wind * MPH, d.hrrr.gust * MPH]) : sum(row(rows, ahead), own)) / MPH;
}

/**
 * How much warmer (°C) a day's high is at a place than on the grid's ground `above` metres over it (below it when
 * negative): in a valley three quarters of the usual 0.65 °C for each 100 m, on a ridge a quarter. Lows aren't moved at
 * all: at night the cold lies in the valleys, and every share of it made them worse. Chosen at 350 mountain stations away
 * from airports (proof/README.md).
 */
export const LAPSE = 0.0065;
export const highMoved = (above: number) => LAPSE * above * (above > 0 ? 0.75 : 0.25);

/** Between the points of a line through `points` (x, y), level outside of them. */
function along(points: readonly (readonly [number, number])[], x: number): number {
  const k = points.findIndex((p) => p[0] >= x);
  if (k === 0) return points[0]![1];
  if (k < 0) return points.at(-1)![1];
  const [a, b] = [points[k - 1]!, points[k]!];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}

/** How much the HRRR counts in an hour's temperature, by hours from now. */
const SHARE = [[1.5, 0.34], [4.5, 0.19], [9, 0.14], [48, 0.13]] as const;
export const tempAt = (hours: number, blend: number, hrrr: number | null) => (hrrr == null ? blend : blend + along(SHARE, hours) * (hrrr - blend));

/** An hour's wind (m/s): its own weights with the HRRR's strongest of that hour, by hours from now. */
const WIND_BLEND = [[1.5, 0.576], [4.5, 0.641], [9, 0.68], [18, 0.69], [30, 0.718], [48, 0.741]] as const;
const WIND_MODEL = [[1.5, 0.429], [4.5, 0.362], [9, 0.305], [18, 0.282], [30, 0.25], [48, 0.217]] as const;
export const windAtHour = (hours: number, blend: number, hrrr: number | null) =>
  hrrr == null ? 0.33 + 0.935 * blend : Math.max(0, along([[4.5, 0], [48, 0.19]], hours) + along(WIND_BLEND, hours) * blend + along(WIND_MODEL, hours) * hrrr);
