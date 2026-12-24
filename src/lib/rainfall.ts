import type { Forecast, RecentPrecip } from "./api/open-meteo";
import { dateFormat } from "./intl";
import type { Translator } from "./i18n/core";
import { rainToCome } from "./weather/rain-to-come";
import { convertPrecip, type PrecipUnit } from "./weather/units";
import { todayIndex } from "./weather/view";

/** The least rain (mm) that makes a day a wet one. */
const WET_DAY_MM = 1;

export interface RainTotals {
  lastHour: number | null;
  /** Since local midnight. */
  today: number | null;
  last24h: number | null;
  last72h: number | null;
  last7d: number | null;
  last30d: number | null;
  /** From the 1st of this month to now. */
  monthToDate: number | null;
  /** Days since the last day with at least WET_DAY_MM: 0 today, 1 yesterday (null: none in the record). */
  dryDays: number | null;
}

const HOUR = 3_600_000;

/** Sum of hourly totals whose hour ends in (from, to]; null when no hour in range has data. */
function sumHours(r: RecentPrecip, fromMs: number, toMs: number): number | null {
  let total = 0;
  let any = false;
  const { time, precip } = r.hourly;
  for (let i = 0; i < time.length; i++) {
    const t = time[i]! * 1000;
    if (t <= fromMs || t > toMs) continue;
    const v = precip[i];
    if (v == null) continue;
    total += v;
    any = true;
  }
  return any ? total : null;
}

/** Index of the day containing `nowMs` (days start at local midnight). */
function dayIndex(r: RecentPrecip, nowMs: number): number {
  const t = r.daily.time;
  let idx = -1;
  for (let i = 0; i < t.length; i++) if (t[i]! * 1000 <= nowMs) idx = i;
  return idx;
}

/** "YYYY-MM" of an epoch in the forecast's zone. */
function monthKey(ms: number, timeZone: string): string {
  try {
    return dateFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(ms).slice(0, 7);
  } catch {
    return new Date(ms).toISOString().slice(0, 7);
  }
}

/** Rainfall (liquid equivalent, mm) over the usual windows up to now. What's ahead is the forecast's to say (lib/weather/rain-to-come). */
export function rainTotals(r: RecentPrecip, nowMs: number): RainTotals {
  const di = dayIndex(r, nowMs);
  const midnight = di >= 0 ? r.daily.time[di]! * 1000 : null;
  const today = midnight != null ? (sumHours(r, midnight, nowMs) ?? 0) : null;

  // Month to date: whole days earlier this month, plus today so far.
  let monthToDate: number | null = null;
  if (di >= 0 && today != null) {
    const key = monthKey(nowMs, r.timezone);
    monthToDate = today;
    for (let i = di - 1; i >= 0; i--) {
      const t = r.daily.time[i]! * 1000;
      if (monthKey(t + 12 * HOUR, r.timezone) !== key) break;
      monthToDate += r.daily.precip[i] ?? 0;
    }
  }

  let dryDays: number | null = null;
  if (di >= 0) {
    if ((today ?? 0) >= WET_DAY_MM) dryDays = 0;
    else
      for (let i = di - 1; i >= 0; i--) {
        if ((r.daily.precip[i] ?? 0) >= WET_DAY_MM) {
          dryDays = di - i;
          break;
        }
      }
  }

  return {
    lastHour: sumHours(r, nowMs - HOUR, nowMs),
    today,
    last24h: sumHours(r, nowMs - 24 * HOUR, nowMs),
    last72h: sumHours(r, nowMs - 72 * HOUR, nowMs),
    last7d: sumHours(r, nowMs - 7 * 24 * HOUR, nowMs),
    last30d: sumHours(r, nowMs - 30 * 24 * HOUR, nowMs),
    monthToDate,
    dryDays,
  };
}

/** When it last rained (`dryDays`), and how much counts as rain, in the reader's unit. */
export function lastRain(dryDays: number | null, unit: PrecipUnit, t: Translator): string {
  if (dryDays === 0) return t("Rain has fallen today.");
  const least = convertPrecip(WET_DAY_MM, unit);
  const amount = `${unit === "in" ? least.toFixed(2) : least}\u00a0${unit}`;
  if (dryDays == null) return t("No day with {amount} or more in the past month.", { amount });
  return dryDays === 1 ? t("Last rain ({amount} or more) was yesterday.", { amount }) : t("Last rain ({amount} or more) was {n} days ago.", { amount, n: dryDays });
}

/**
 * Daily totals for the last `past` days through the next `ahead` days (today included in `ahead`). The days to come are
 * the forecast's own, as is the rest of today: `r` comes from one model alone, and would deny what the page says above it.
 */
export function dailyBars(r: RecentPrecip, f: Forecast, nowMs: number, past = 14, ahead = 3): { time: number; mm: number; future: boolean; today: boolean }[] {
  const di = dayIndex(r, nowMs);
  if (di < 0) return [];
  const out = r.daily.time.slice(Math.max(0, di - past), di).map((t, i) => ({ time: t * 1000, mm: r.daily.precip[Math.max(0, di - past) + i] ?? 0, future: false, today: false }));
  const today = r.daily.time[di]!;
  out.push({ time: today * 1000, mm: (sumHours(r, today * 1000, nowMs) ?? 0) + (rainToCome(f, nowMs) ?? 0), future: false, today: true });
  const next = todayIndex(f, nowMs) + 1;
  for (let i = next; i < Math.min(f.daily.time.length, next + ahead - 1); i++) {
    const mm = f.daily.precipSum[i];
    if (mm != null) out.push({ time: f.daily.time[i]! * 1000, mm, future: true, today: false });
  }
  return out;
}
