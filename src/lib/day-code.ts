/**
 * What a day is called. Open-Meteo's code for a day is its highest hour's, and snow's are higher than rain's: one hour of
 * snow made a day of rain "Snow", at 61 °F. So a day has the name of what falls longest and most in what's left of it.
 * Freezing rain leads however short it is, then thunder, then snow that stays to be shovelled. What comes after what is in
 * lib/day-course.
 *
 * Runs in the Android background runner too; Android's own forecast goes by the same rules (StoredForecast.course).
 */
import type { Forecast } from "./api/forecast-shape";
import { danger, hoursOf, isIce, isSnow, isStorm, ownDanger, slightIce } from "./day-chance";

export type DayFalls = "rain" | "snow" | "mix" | "ice" | "storm";
type Hourly = Forecast["hourly"];
export type Days = Pick<Forecast, "hoursTo" | "codes"> & { hourly: Pick<Hourly, "time" | "code" | "precipProb"> & Partial<Pick<Hourly, "precip" | "snowfall" | "temp">>; daily: Pick<Forecast["daily"], "time"> };

const HOUR = 3600;
/** 68: rain and snow mixed, only from Environment Canada and Google. */
const kindOf = (code: number): DayFalls => (isStorm(code) ? "storm" : isIce(code) ? "ice" : isSnow(code) ? "snow" : code === 68 ? "mix" : "rain");
export const isHeavySnow = (code: number) => [75, 86].includes(code);
/** So much snow (cm), or so many hours of heavy snow, name the day whatever else falls. */
const MUCH_SNOW = 5;
const HEAVY_HOURS = 3;
/** From this chance (%) on an hour of ice names the day, as in the mix (lib/us-mix); `slightIce` isn't even in its words. */
const ICE_LEADS = 20;
/** Rain fewer hours after thunder is still the thunderstorms', but not likely rain after unlikely thunder: that has its own name. */
const STORMY = 4;
/** From this chance (%) on an hour is likely: ice and thunder without such an hour are "possible". */
export const LIKELY = 50;
/** No snow, and nothing that freezes, when it's nowhere colder than this (°C). */
const TOO_WARM = 3;

export interface WetHour {
  /** When it begins (ms). */
  at: number;
  code: number;
  kind: DayFalls;
  chance: number;
  mm: number;
  cm: number;
  /** Heavy snow in an hour too unlikely for more than "a chance of": it's only in the words, never the day's name. */
  faint?: true;
}

/**
 * The hours of rain and snow that day `k` still has at `now` (ms). When a part of its hours isn't known they don't make the
 * day's name, unless there's ice or thunder in the others.
 */
export function wetHours(f: Days, k: number, now: number, code = f.hourly.code): WetHour[] {
  const { time, precipProb, precip, snowfall } = f.hourly;
  const end = f.daily.time[k]! + 23 * HOUR;
  const left = hoursOf(f, k, now);
  const slight = slightIce(f, left);
  // Each hour's rain is what falls up to its time.
  let thunder = NaN;
  let likely = false;
  const all = left.flatMap((i): WetHour[] => {
    const own = code[i] ?? 0;
    const faint = own < 51 && isHeavySnow(f.codes?.[i] ?? 0);
    const c = faint ? f.codes![i]! : own;
    if (c < 51 || slight.includes(i)) return [];
    const chance = precipProb[i] ?? 100;
    const near = i - thunder < STORMY;
    const kind = kindOf(c) === "rain" && near && (likely || chance < LIKELY) ? "storm" : kindOf(c);
    if (isStorm(c)) likely = chance >= LIKELY || (near && likely);
    if (kind === "storm") thunder = i;
    return [{ at: (time[i]! - HOUR) * 1000, code: c, kind, chance, mm: precip?.[i] ?? 0, cm: isSnow(c) ? (snowfall?.[i] ?? 0) : 0, ...(faint && { faint }) }];
  });
  const faint = all.filter((h) => h.faint);
  // Not beside heavy snow that is likely: that has its own time.
  const wet = !all.some((h) => !h.faint && isHeavySnow(h.code)) && (faint.length >= HEAVY_HOURS || faint.reduce((a, h) => a + h.cm, 0) >= MUCH_SNOW) ? all : all.filter((h) => !h.faint);
  const known = time.at(-1)! >= end && left.every((i) => code[i] != null);
  return (f.hoursTo ?? end) >= end && (known || wet.some((h) => h.kind === "storm" || (h.kind === "ice" && h.chance >= ICE_LEADS))) ? wet : [];
}

/** What gives these hours their name: the danger, else the longer and the more (its share of the hours, by their chances, and of the amount). */
export function mainOf(hours: readonly WetHour[]): DayFalls {
  const wet = hours.filter((h) => !h.faint);
  const all = (key: "chance" | "mm" | "cm", kind?: DayFalls) => wet.reduce((a, h) => a + (kind == null || h.kind === kind ? h[key] : 0), 0);
  const share = (kind: DayFalls) => all("chance", kind) / (all("chance") || 1) + all("mm", kind) / (all("mm") || 1);
  const much = all("cm") >= MUCH_SNOW || wet.filter((h) => isHeavySnow(h.code)).length >= HEAVY_HOURS;
  // Beside much snow a little freezing drizzle doesn't name the day, unless it's the longer and likelier; the words have both.
  const drizzle = all("chance", "ice") > all("chance", "snow");
  if (wet.every((h) => h.kind === "ice") || wet.some((h) => h.kind === "ice" && h.chance >= ICE_LEADS && (!much || h.code !== 56 || drizzle))) return "ice";
  if (wet.some((h) => h.kind === "storm")) return "storm";
  if (much) return "snow";
  const [rain, snow, mix] = [share("rain"), share("snow"), share("mix")];
  return mix > Math.max(rain, snow) ? "mix" : snow > rain ? "snow" : "rain";
}

/** The code for those hours, heavy snow before snow showers; null without any. */
export function codeOf(wet: readonly WetHour[]): number | null {
  const main = mainOf(wet);
  const rank = (code: number) => code + (isHeavySnow(code) ? 20 : 0);
  return wet.reduce<number | null>((a, h) => (h.kind === main && !h.faint && rank(h.code) > rank(a ?? 0) ? h.code : a), null);
}

/** What the cold makes of a day whose hours say nothing: snow where it freezes all the time, rain where it never comes near, else what it was. */
function byCold(temps: readonly number[], was: number): number {
  const coldest = Math.min(...temps);
  if (coldest > TOO_WARM) return 61;
  return Math.max(...temps) <= 0 ? 71 : danger(was) ? (coldest > 0 ? 61 : 71) : was;
}

/**
 * The forecast with each day's code from its hours, today's from those still to come. When all of them are too unlikely to
 * show (`Forecast.codes` still has them), they name the day all the same: many small chances make a day of rain too. Days
 * without hours of rain or snow keep their code, and so do those with a smaller chance than `some`, all but for thunder and ice.
 */
export function withDayCodes<F extends Days & { daily: Pick<Forecast["daily"], "code" | "precipProbMax"> }>(f: F, now: number, some: number): F {
  const code = f.daily.code.map((was, k) => {
    const own = codeOf(wetHours(f, k, now));
    if (danger(own)) return own;
    // Past the source's own hours (Google's) the day is named by the source alone.
    if ((f.daily.precipProbMax[k] ?? 100) < some || ownDanger(f, k, now) || (f.hoursTo ?? Infinity) < f.daily.time[k]! + 23 * HOUR) return was;
    const left = hoursOf(f, k, now);
    if (own != null || !left.length || left.some((i) => f.hourly.code[i] == null)) return own ?? was;
    // Only ice that's too unlikely for the words: still nothing else.
    const ice = left.map((i) => f.hourly.code[i]!).filter(isIce);
    return codeOf(wetHours(f, k, now, f.codes)) ?? (ice.length ? Math.max(...ice) : (was ?? 0) > 50 ? byCold(left.map((i) => f.hourly.temp?.[i] ?? 1), was!) : was);
  });
  return { ...f, daily: { ...f.daily, code } };
}
