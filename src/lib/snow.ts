/**
 * How much snow falls tomorrow and the day after, as a range: one number is right within an inch about every second
 * time, and for big storms seldom. The amounts are the mix's (lib/us-mix). Its range was fitted on 173 days of the
 * winters 2024/25 to 2026/27 at 308 places that measure snow, and checked on 170 others. By size and day it held the
 * measured amount 75 to 96 times in 100 at climate stations, and down to 66 at volunteer observers. Big storms are its
 * weak spot: of 101 cases with 6 inches or more, 21 went over the top of the range.
 */
import type { Forecast } from "./api/open-meteo";
import { todayIndex } from "./weather/day-view";

/** In inches of the amount, tomorrow and the day after: [slope, add] of the line one in ten stays under, and of the one nine in ten do. */
const LINES = [
  [[0.328, -0.244], [1.259, 1.418]],
  [[0.189, -0.173], [1.329, 1.287]],
] as const;
/** Less than this (inches) isn't said: a quarter of those days or more had none. */
const LEAST = 1;
const CM = 2.54;

/** Alerts whose text can name an amount of snow (./snow-warning, which only then has to be read). */
export const WINTER = /snow|winter|blizzard|ice storm/i;

export interface SnowRange {
  /** Index into `f.daily`. */
  day: number;
  /** 1: tomorrow, 2: the day after. */
  ahead: 1 | 2;
  /** cm: the likeliest, and the range. */
  amount: number;
  from: number;
  to: number;
  /** An official alert names an amount for that day, and this one fits it (lib/snow-warning). */
  named?: boolean;
}

/** Only for the mixed forecast of the 48 states: nobody has measured the others. */
export function snowRanges(f: Forecast, now: number): SnowRange[] {
  if (f.mixed !== true) return [];
  const { time, snowfall } = f.hourly;
  const today = todayIndex(f, now);
  return ([1, 2] as const).flatMap((ahead) => {
    const day = today + ahead;
    const start = f.daily.time[day];
    if (start == null) return [];
    const end = f.daily.time[day + 1] ?? start + 86_400;
    // Each hour's snow is what fell in the hour that ends then.
    const hours = time.flatMap((t, i) => (t > start && t <= end ? [snowfall[i]] : [])).filter((v) => v != null);
    const amount = hours.reduce((a, b) => a + b, 0) / CM;
    if (hours.length < 23 || amount < LEAST) return [];
    const [low, high] = LINES[ahead - 1]!;
    return [{ day, ahead, amount: amount * CM, from: Math.max(0, low[0] * amount + low[1]) * CM, to: (high[0] * amount + high[1]) * CM }];
  });
}

/** Whether it snows by the page's word for now, which can be an airport's where the forecast has rain (lib/aviation/word): what's still to come is water then too. */
export const snowsNow = ({ current: { falls, code } }: Forecast) => !!falls && code != null && ((code >= 68 && code <= 77) || code === 85 || code === 86);
/** Whether snow falls at any time from `from` to `to` (epoch ms): the forecast's precipitation is its water then, not its depth. */
export const snowIn = (f: Forecast, from: number, to: number) => f.hourly.time.some((s, i) => (f.hourly.snowfall[i] ?? 0) > 0 && s * 1000 > from && s * 1000 - 3_600_000 < to);
