/**
 * What a day is called. Open-Meteo's code for a day is its highest hour's, and snow's are higher than rain's: one hour of
 * snow made a day of rain "Snow", at 61 °F. So a day has the name of what falls longest and most in what's left of it.
 * Freezing rain leads however short it is, then thunder, then snow that stays to be shovelled. What comes after what is in
 * lib/day-course.
 *
 * Runs in the Android background runner too; Android's own forecast goes by the same rules (StoredForecast.course).
 */
import type { Forecast } from "./api/forecast-shape";
import { danger, hadDanger, hoursOf, ICE_SAID, isIce, isSnow, isStorm } from "./day-chance";

export type DayFalls = "rain" | "snow" | "ice" | "storm";
type Hourly = Forecast["hourly"];
export type Days = Pick<Forecast, "hoursTo"> & { hourly: Pick<Hourly, "time" | "code" | "precipProb"> & Partial<Pick<Hourly, "precip" | "snowfall" | "temp">>; daily: Pick<Forecast["daily"], "time"> };

const HOUR = 3600;
const RAIN_AND_SNOW = 68;
const kindOf = (code: number): DayFalls => (isStorm(code) ? "storm" : isIce(code) ? "ice" : isSnow(code) ? "snow" : "rain");
export const isHeavySnow = (code: number) => [75, 86].includes(code);
/** So much snow (cm), or so many hours of heavy snow, name the day whatever else falls. */
const MUCH_SNOW = 5;
const HEAVY_HOURS = 3;
/** From this chance (%) on an hour of ice names the day, as in the mix (lib/us-mix); from `ICE_SAID` on it's in the words. */
const ICE_LEADS = 20;
/** Rain fewer hours after thunder is still the thunderstorms'. */
const STORMY = 4;
/** No snow, and nothing that freezes, when it's nowhere colder than this (°C). */
const TOO_WARM = 3;

/**
 * The hours of rain and snow that day `k` still has at `now` (ms), each from when it begins. When a part of its hours isn't
 * known they don't make the day's name, unless there's ice or thunder in the others.
 */
export function wetHours(f: Days, k: number, now: number, code = f.hourly.code) {
  const { time, precipProb, precip, snowfall } = f.hourly;
  const end = f.daily.time[k]! + 23 * HOUR;
  const left = hoursOf(f, k, now);
  // Each hour's rain is what falls up to its time.
  let thunder = NaN;
  const wet = left.flatMap((i) => {
    const c = code[i] ?? 0;
    const chance = precipProb[i] ?? 100;
    if (c < 51 || (isIce(c) && chance < ICE_SAID)) return [];
    const kind = kindOf(c) === "rain" && i - thunder < STORMY ? "storm" : kindOf(c);
    if (kind === "storm") thunder = i;
    return [{ at: (time[i]! - HOUR) * 1000, code: c, kind, chance, mm: precip?.[i] ?? 0, cm: isSnow(c) ? (snowfall?.[i] ?? 0) : 0 }];
  });
  const known = time.at(-1)! >= end && left.every((i) => code[i] != null);
  return (f.hoursTo ?? end) >= end && (known || wet.some((h) => h.kind === "storm" || (h.kind === "ice" && h.chance >= ICE_LEADS))) ? wet : [];
}

/** What gives these hours their name: the danger, else the longer and the more (its share of the hours, by their chances, and of the amount). */
export function mainOf(wet: ReturnType<typeof wetHours>): DayFalls {
  const all = (key: "chance" | "mm" | "cm") => wet.reduce((a, h) => a + h[key], 0) || 1;
  const [chance, mm] = [all("chance"), all("mm")];
  const much = all("cm") >= MUCH_SNOW || wet.filter((h) => isHeavySnow(h.code)).length >= HEAVY_HOURS;
  // Beside much snow a little freezing drizzle doesn't name the day, unless it's the longer and likelier; the words have both.
  const drizzle = wet.reduce((a, h) => a + (h.kind === "ice" ? h.chance : h.kind === "snow" ? -h.chance : 0), 0) > 0;
  if (wet.every((h) => h.kind === "ice") || wet.some((h) => h.kind === "ice" && h.chance >= ICE_LEADS && (!much || h.code !== 56 || drizzle))) return "ice";
  if (wet.some((h) => h.kind === "storm")) return "storm";
  return much || wet.reduce((a, h) => a + (h.kind === "snow" ? 1 : h.kind === "rain" ? -1 : 0) * (h.chance / chance + h.mm / mm), 0) > 0 ? "snow" : "rain";
}

/** The code for those hours, heavy snow before snow showers, "rain and snow" only when most of them have it; null without any. */
export function codeOf(wet: ReturnType<typeof wetHours>): number | null {
  const main = mainOf(wet);
  const codes = wet.filter((h) => h.kind === main).map((h) => h.code);
  const mixed = codes.filter((c) => c === RAIN_AND_SNOW).length * 2 > codes.length;
  const rank = (code: number) => (code === RAIN_AND_SNOW && !mixed ? 1 : code + (isHeavySnow(code) ? 20 : 0));
  return codes.length ? codes.reduce((a, c) => (rank(c) > rank(a) ? c : a)) : null;
}

/**
 * The forecast with each day's code from its hours, today's from those still to come. `codes`: the hours' own, before the
 * sky's took the place of unlikely ones: many of those make a day of rain too, and have to say what it is. Days without
 * hours of rain or snow keep their code, and so do those with a smaller chance than `some`, all but for thunder and ice.
 */
export function withDayCodes<F extends Days & { daily: Pick<Forecast["daily"], "code" | "precipProbMax"> }>(f: F, now: number, some: number, codes = f.hourly.code): F {
  const code = f.daily.code.map((was, k) => {
    const own = codeOf(wetHours(f, k, now));
    if (danger(own)) return own;
    // The day's own thunder or ice stays when none of its hours has any: then it's not from them, and isn't over.
    if ((f.daily.precipProbMax[k] ?? 100) < some || (danger(was) && !hadDanger(f, k))) return was;
    const left = hoursOf(f, k, now);
    if (own != null || !left.length || left.some((i) => f.hourly.code[i] == null)) return own ?? was;
    const coldest = Math.min(...left.map((i) => f.hourly.temp?.[i] ?? 0));
    // Snow where every hour left is too warm for it is rain; ice that's over is what the cold makes of the rest.
    const rest = isIce(was!) || (isSnow(was!) && coldest > TOO_WARM) ? (coldest > 0 ? 61 : 71) : was;
    return codeOf(wetHours(f, k, now, codes)) ?? rest;
  });
  return { ...f, daily: { ...f.daily, code } };
}
