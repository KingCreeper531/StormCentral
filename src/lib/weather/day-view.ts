/** The day in the forecast as Daily shows it. Every page has ./view. */
import type { Forecast } from "../api/open-meteo";
import { currentHourIndex } from "./view";

export function hourRange(f: Forecast, nowMs: number, count: number) {
  const start = currentHourIndex(f, nowMs);
  const end = Math.min(f.hourly.time.length, start + count);
  return { start, end, idx: Array.from({ length: end - start }, (_, k) => start + k) };
}

/** Whether what was measured at `time` (in seconds) still tells of now: for an hour. A forecast kept from this morning doesn't. */
export const measuredNow = (time: number | null | undefined, nowMs: number): boolean => time != null && Math.abs(nowMs - time * 1000) <= 3_600_000;

/**
 * The forecast with the current readings as this hour's temperature, what it
 * feels like and wind, for a chart that calls its first hour "Now" beside the
 * big figures: the hour's own values are from when it began, and late in it
 * they can be far off. Its strongest gust stands at its end (hour-row.ts),
 * and stays when it's stronger than the one right now. While an airport nearby has rain or snow (`current.reported`), its
 * icon is a cloud, not a sun.
 */
export function withReading(f: Forecast, nowMs: number): Forecast {
  const i = f.hourly.time.findIndex((t) => t * 1000 <= nowMs && nowMs < (t + 3600) * 1000);
  const { time, temp, feelsLike, windSpeed, windDir, windGust } = f.current;
  if (i < 0 || !Number.isFinite(temp) || !measuredNow(time, nowMs)) return f;
  const put = (s: readonly (number | null)[], now: number | null, at = i) => s.map((v, k) => (k === at ? (now ?? v) : v));
  const h = f.hourly;
  const code = f.current.reported && (h.code[i + 1] ?? 3) < 3 ? put(h.code, 3, i + 1) : h.code;
  return { ...f, hourly: { ...h, code, temp: put(h.temp, temp), feelsLike: put(h.feelsLike, feelsLike), wind10: put(h.wind10, windSpeed), dir10: put(h.dir10, windDir), gust10: put(h.gust10, windGust == null ? null : Math.max(windGust, h.gust10[i + 1] ?? 0), i + 1) } };
}

/** Today's daily index (first daily slot whose date is ≥ local today). */
export function todayIndex(f: Forecast, nowMs: number) {
  const t = nowMs / 1000;
  const d = f.daily.time;
  // A day ends where the next one starts: DST change days are 23 or 25 hours long.
  for (let i = 0; i < d.length; i++) if ((d[i + 1] ?? d[i]! + 86400) > t) return i;
  return 0;
}

/**
 * Lowest low and highest high over the daily slots `idx`, skipping days with
 * no value (regional models return nulls past their range); null when none has one.
 */
export function dailyTempRange(f: Forecast, idx: readonly number[]): { min: number; max: number } | null {
  const temps = idx.flatMap((i) => [f.daily.tMin[i], f.daily.tMax[i]]).filter((v): v is number => v != null);
  return temps.length ? { min: Math.min(...temps), max: Math.max(...temps) } : null;
}

/**
 * The middle (epoch ms) of a forecast's day, to name it by. Open-Meteo cuts every day by the clock of today, so in the
 * week before the clocks go back the later ones begin at 11 PM the evening before.
 */
export const middayOf = (day: number) => (day + 12 * 3600) * 1000;
