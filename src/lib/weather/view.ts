/** Helpers for slicing a columnar forecast relative to "now". */
import type { Forecast } from "../api/open-meteo";
import { deviceZone, deviceByName, timePrefsVersion, withClock, zoneFor, type PlaceZone } from "../clock";
import { dateFormat } from "../intl";
import type { Translator } from "../i18n/core";
import { midnightWords } from "../midnight";

/** Index of the hourly slot containing `nowMs` (hourly.time is epoch seconds). */
export function currentHourIndex(f: Forecast, nowMs: number): number {
  const t = nowMs / 1000;
  const times = f.hourly.time;
  let i = 0;
  while (i + 1 < times.length && times[i + 1]! <= t) i++;
  return i;
}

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
 * and stays when it's stronger than the one right now.
 */
export function withReading(f: Forecast, nowMs: number): Forecast {
  const i = f.hourly.time.findIndex((t) => t * 1000 <= nowMs && nowMs < (t + 3600) * 1000);
  const { time, temp, feelsLike, windSpeed, windDir, windGust } = f.current;
  if (i < 0 || !Number.isFinite(temp) || !measuredNow(time, nowMs)) return f;
  const put = (s: readonly (number | null)[], now: number | null, at = i) => s.map((v, k) => (k === at ? (now ?? v) : v));
  const h = f.hourly;
  return { ...f, hourly: { ...h, temp: put(h.temp, temp), feelsLike: put(h.feelsLike, feelsLike), wind10: put(h.wind10, windSpeed), dir10: put(h.dir10, windDir), gust10: put(h.gust10, windGust == null ? null : Math.max(windGust, h.gust10[i + 1] ?? 0), i + 1) } };
}

export function pick<T>(arr: readonly T[], idx: readonly number[]): T[] {
  return idx.map((i) => arr[i]!);
}

export function msTimes(f: Forecast, idx: readonly number[]) {
  return idx.map((i) => f.hourly.time[i]! * 1000);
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
 * A formatter in `tz` that follows the 12/24-hour and time zone settings (lib/clock).
 * `locale` is the display language's ("es-US": pass `t.locale`); the device's when omitted.
 */
export const fmtIn = (tz: PlaceZone, opts: Intl.DateTimeFormatOptions, locale?: string) =>
  dateFormat(locale, withClock({ ...opts, timeZone: zoneFor(tz) }));

/**
 * A date formatter for the place's days (daily rows, "today" there). Daily
 * times are the place's local midnights, so they are read in its zone even
 * with "This device" chosen: in the device's zone, a place to the east would
 * show the day before.
 */
export function dayFmtIn(tz: string | undefined, opts: Intl.DateTimeFormatOptions, locale?: string) {
  try {
    return dateFormat(locale, { ...opts, timeZone: tz });
  } catch {
    return new Intl.DateTimeFormat(locale, opts); // unknown zone name: the device's
  }
}

/**
 * The middle (epoch ms) of a forecast's day, to name it by. Open-Meteo cuts every day by the clock of today, so in the
 * week before the clocks go back the later ones begin at 11 PM the evening before.
 */
export const middayOf = (day: number) => (day + 12 * 3600) * 1000;

/** Clock formatters by zone and locale (`""` = the device's); lists render many rows per tick. */
const clocks = new Map<string, Intl.DateTimeFormat>();
function clockFmt(tz: string | undefined, withZone: boolean, locale: string | undefined) {
  const key = `${tz ?? ""}|${withZone}|${locale ?? ""}|${timePrefsVersion()}`;
  let f = clocks.get(key);
  if (!f) {
    try {
      f = fmtIn(tz, { hour: "numeric", minute: "2-digit", ...(withZone && { timeZoneName: "short" }) }, locale);
    } catch {
      f = fmtIn(undefined, { hour: "numeric", minute: "2-digit" }, locale); // unknown zone name: device clock
    }
    clocks.set(key, f);
  }
  return f;
}

const HOUR = 3_600_000;

/**
 * Clock time ("5:45 PM") in the selected location's zone, so it agrees with
 * the forecast and every other time on screen. When that zone's clock reads
 * differently from the device's at that instant (viewing a place elsewhere),
 * the zone is named ("5:45 PM CDT"), so the time can't be misread. A null zone
 * is a place whose zone isn't known yet: the device's, always named. So is the
 * zone in the hour that comes twice when daylight saving ends: a warning sent
 * at 1:18 AM CDT until 1:15 AM CST would otherwise end before it began.
 * `locale`: the display language's (`t.locale`, "5:45 p. m."); the device's when omitted.
 */
export function clockIn(zone: PlaceZone, at: Date | number | string, locale?: string): string {
  const d = at instanceof Date ? at : new Date(at);
  const tz = zoneFor(zone);
  const fmt = clockFmt(tz, false, locale);
  const there = fmt.format(d);
  const twice = [-HOUR, HOUR].some((ms) => fmt.format(d.getTime() + ms) === there);
  if (!twice && !deviceByName(zone) && (!tz || clockFmt(undefined, false, locale).format(d) === there)) return there;
  return shortZone(clockFmt(tz, true, locale).format(d), tz ?? deviceZone());
}

/** Names their people use for zones that browsers write as an offset: Chamorro time, Samoa's, and Newfoundland's, where clocks also change. */
const NAMES: Record<string, Record<string, string>> = {
  "Pacific/Guam": { "+10": "ChST" },
  "Pacific/Saipan": { "+10": "ChST" },
  "Pacific/Pago_Pago": { "-11": "SST" },
  "America/St_Johns": { "-3:30": "NST", "-2:30": "NDT" },
};
export const shortZone = (clock: string, zone: string | null | undefined) => clock.replace(/(?:GMT|UTC)([+\-−]\d+(?::\d+)?)/, (all, offset: string) => NAMES[zone ?? ""]?.[offset.replace("−", "-")] ?? all);

/** Day formatters by zone, locale and kind. */
const days = new Map<string, Intl.DateTimeFormat>();
function dayFmt(tz: string | undefined, kind: "date" | "weekday" | "long" | "short" | "clock", locale: string | undefined) {
  const key = `${tz ?? ""}|${kind}|${locale ?? ""}`;
  let f = days.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions =
      kind === "clock" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : kind === "weekday" ? { weekday: "short" } : kind === "long" ? { weekday: "long" } : kind === "short" ? { month: "short", day: "numeric" } : { year: "numeric", month: "numeric", day: "numeric" };
    f = dayFmtIn(tz, opts, locale);
    days.set(key, f);
  }
  return f;
}

/** The day `at` falls on in the zone ("Wed", or "Jan 4" from a week away on), or null when it's today there. */
export function dayUnlessToday(zone: PlaceZone, at: Date, now: number, locale: string | undefined, weekday: "weekday" | "long" = "weekday"): string | null {
  const tz = zoneFor(zone);
  const date = dayFmt(tz, "date", undefined);
  if (date.format(at) === date.format(now)) return null;
  return dayFmt(tz, Math.abs(at.getTime() - now) < 6 * 86_400_000 ? weekday : "short", locale).format(at);
}

type Lang = Pick<Translator, "lang" | "locale">;
/** Spanish clock times take an article: "la 1:00", "las 5:45". */
const withArticle = (clock: string) => `${/^0?1\D/.test(clock) ? "la" : "las"} ${clock}`;

/**
 * When something ends, to go after "until": the clock, and the day too when
 * that isn't today, because watches and winter warnings run for days ("until
 * 12:00 PM" on one ending Wednesday reads as nearly over). "5:45 PM",
 * "Wed 12:00 PM"; in Spanish with its article, "las 5:45 p. m.",
 * "el mié a las 12:00 p. m.".
 */
export function untilIn(zone: PlaceZone, at: Date | number | string, now: number, t: Lang): string {
  const d = at instanceof Date ? at : new Date(at);
  const clock = clockIn(zone, d, t.locale);
  const day = dayUnlessToday(zone, d, now, t.locale);
  if (t.lang === "es") return day ? `el ${day} a ${withArticle(clock)}` : withArticle(clock);
  return day ? `${day} ${clock}` : clock;
}

/**
 * `untilIn` for the end of a warning, which is often midnight: "midnight tonight", "midnight Friday" (lib/midnight).
 * `from`: when it begins, if that's still ahead: the end's day is only said when it isn't the same one.
 */
export function endIn(zone: PlaceZone, at: number | string, now: number, t: Lang, from = now): string {
  const end = new Date(at);
  if (dayFmt(zoneFor(zone), "clock", "en-US").format(end) !== "00:00") return untilIn(zone, end, from, t);
  const eve = new Date(end.getTime() - 1);
  const today = dayUnlessToday(zone, eve, now, t.locale) === null;
  // The zone, where the clock would name it: "midnight tonight CST".
  const named = clockIn(zone, end, t.locale).replace(/^[\d:]+(\s?([ap]\.\s?m\.|[ap]m))?\s*/i, "");
  return [midnightWords(today ? "today" : dayUnlessToday(zone, eve, from, t.locale, "long"), t.lang), named].filter(Boolean).join(" ");
}

/** When something was sent, to go after "issued": like `untilIn`, but "a las 5:45 p. m." in Spanish. */
export function issuedIn(zone: PlaceZone, at: Date | number | string, now: number, t: Lang): string {
  const text = untilIn(zone, at, now, t);
  return t.lang === "es" && !text.startsWith("el ") ? `a ${text}` : text;
}
