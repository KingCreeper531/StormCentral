/**
 * The chance that it rains or snows at some time of a day, from the chances of its hours.
 *
 * Open-Meteo's own figure for a day is its largest hourly one, and that runs far too low: "30%" for tomorrow was
 * followed by rain on 57 of 100 days. In the contiguous US the hourly chances are those of NOAA's National Blend: one
 * for every hour at first, and from about a day and a half on one for every six hours, repeated in each of them. The
 * weights below were fitted on 82 days from December 2024 to December 2026 at 168 airports. On 41 other days, "30%"
 * for tomorrow meant 30 of 100, and 31 of 100 for the days after it up to a week ahead; days 8 and 9 weren't tested.
 *
 * Runs in the Android background runner too.
 */
import type { Forecast } from "./api/forecast-shape";
import { in48States } from "./us-outline";

/** How much the largest chance counts, how much the chance that any hour is wet, and a constant (log-odds). */
type Weights = readonly [most: number, any: number, add: number];

/** By days ahead: today, 1, 2, 3, 4 and 5, 6 on. */
const WEIGHTS: readonly Weights[] = [
  [0.845, 0.479, 0.463],
  [0.589, 0.596, -0.098],
  [0.385, 0.584, -0.299],
  [0.124, 0.75, -0.526],
  [0.134, 0.735, -0.524],
  [0.143, 0.712, -0.5],
];
const weightsFor = (ahead: number) => WEIGHTS[ahead <= 4 ? ahead : ahead === 5 ? 4 : 5]!;

const HOUR = 3600;
/** From here on, equal chances may be one six-hour figure repeated; before it, each hour has its own. */
const SIX_HOURLY_FROM = 30 * HOUR;

const logOdds = (p: number) => {
  const q = Math.min(0.99, Math.max(0.01, p));
  return Math.log(q / (1 - q));
};

/** From hourly chances (0..100), each for the hour that ends at its time (epoch seconds); null without any. */
export function chanceOf(hours: readonly { time: number; chance: number | null }[], now: number, ahead: number): number | null {
  let most = 0;
  let dry = 1;
  let known = false;
  let before: number | null = null;
  for (const { time, chance } of hours) {
    if (chance != null) {
      known = true;
      most = Math.max(most, chance / 100);
      // A six-hour figure is in all of its hours, which end at 0, 6, 12 and 18 UTC. It counts once.
      const again = chance === before && time > now + SIX_HOURLY_FROM && (time / HOUR - 1) % 6 !== 0;
      if (!again) dry *= 1 - chance / 100;
    }
    before = chance;
  }
  if (!known) return null;
  const [a, b, c] = weightsFor(ahead);
  const p = 1 / (1 + Math.exp(-(a * logOdds(most) + b * logOdds(1 - dry) + c)));
  // Never below its own wettest hour, which the page shows as well.
  return Math.round(100 * Math.max(p, most));
}

/** The Open-Meteo sources whose US chances are the National Blend's: the best match, GFS and the Blend itself. */
const WITH_BLEND = new Set<string | null>([null, "gfs_seamless", "ncep_nbm_conus"]);
/** The same, as a forecast names them (lib/forecast-sources). */
const FROM_BLEND = new Set<string | undefined>([undefined, "auto", "gfs", "nbm", "own"]);

/** Whether this forecast's day chances were worked out here (`withDayChances`). */
export const worksOutDays = (f: Forecast) => f.dayChances === true && FROM_BLEND.has(f.source);

/**
 * The chance that it's wet at some time in these hours (indexes into `f.hourly`), by the same rule as today's, so
 * what the page says of tonight fits the day's figure. Elsewhere in the world, and from other sources: the largest.
 */
export function chanceIn(f: Forecast, hours: readonly number[], now: number): number | null {
  const list = hours.map((i) => ({ time: f.hourly.time[i]!, chance: f.hourly.precipProb[i] ?? null }));
  if (worksOutDays(f)) return chanceOf(list, now / 1000, 0);
  const known = list.flatMap((h) => (h.chance == null ? [] : [h.chance]));
  return known.length ? Math.max(...known) : null;
}

/**
 * The forecast with each day's chance of rain worked out from its hours, today's from those still to come. Elsewhere
 * in the world, and with models that have chances of their own, Open-Meteo's figure stays: nobody has measured those.
 * The place is the one asked for: the answer names the middle of its grid square, which may lie across the border.
 */
export function withDayChances(f: Forecast, model: string | null = null, { lat, lon }: { lat: number; lon: number } = f): Forecast {
  if (!WITH_BLEND.has(model) || !in48States(lat, lon)) return f;
  return { ...f, dayChances: true, daily: { ...f.daily, precipProbMax: chancesByDay(f.daily, f.hourly.time, f.hourly.precipProb, f.fetchedAt / 1000) } };
}

/** The days' chances from the hours' (times in epoch seconds); where a day has no hours, what was shown stays. */
export function chancesByDay(days: { time: number[]; precipProbMax: (number | null)[] }, times: readonly number[], chances: readonly (number | null)[], now: number): (number | null)[] {
  const today = days.time.reduce((k, t, i) => (t <= now ? i : k), 0);
  return days.precipProbMax.map((shown, k) => {
    if (k < today) return shown;
    const from = Math.max(days.time[k]!, k === today ? now : 0);
    const to = days.time[k + 1] ?? days.time[k]! + 24 * HOUR;
    const hours = times.flatMap((time, i) => (time > from && time <= to ? [{ time, chance: chances[i] ?? null }] : []));
    return chanceOf(hours, now, k - today) ?? shown;
  });
}
