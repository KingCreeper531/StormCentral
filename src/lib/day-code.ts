/**
 * What a day is called. Open-Meteo's code for a day is its highest hour's, and snow's are higher than rain's: one hour of
 * snow made a day of rain "Snow", at 61 °F. So a day has the name of what falls longest and most in what's left of it.
 * Freezing rain leads however short it is, then thunder, then snow that stays to be shovelled. What comes after what is in
 * lib/day-course.
 *
 * Runs in the Android background runner too; Android's own forecast goes by the same rules (StoredForecast.course).
 */
import type { Forecast } from "./api/forecast-shape";
import { danger, hoursOf, isIce, isSnow, isStorm } from "./day-chance";

export type DayFalls = "rain" | "snow" | "ice" | "storm";
type Hourly = Forecast["hourly"];
export type Days = Pick<Forecast, "hoursTo"> & { hourly: Pick<Hourly, "time" | "code" | "precipProb"> & Partial<Pick<Hourly, "precip" | "snowfall" | "temp">>; daily: Pick<Forecast["daily"], "time"> };

const HOUR = 3600;
const kindOf = (code: number): DayFalls => (isStorm(code) ? "storm" : isIce(code) ? "ice" : isSnow(code) ? "snow" : "rain");
export const isHeavySnow = (code: number) => [75, 86].includes(code);
/** So much snow (cm), or so many hours of heavy snow, name the day whatever else falls. */
const MUCH_SNOW = 5;
const HEAVY_HOURS = 3;
/** Rain fewer hours after thunder is still the thunderstorms'. */
const STORMY = 4;
/** No snow, and nothing that freezes, when it's nowhere colder than this (°C). */
const TOO_WARM = 3;

/** The hours of rain and snow that day `k` still has at `now` (ms), each from when it begins; none when a part of its hours isn't known. */
export function wetHours(f: Days, k: number, now: number, code = f.hourly.code) {
  const { time, precipProb, precip, snowfall } = f.hourly;
  const left = hoursOf(f, k, now);
  if ((f.hoursTo ?? time.at(-1)!) < f.daily.time[k]! + 23 * HOUR || left.some((i) => code[i] == null)) return [];
  // Each hour's rain is what falls up to its time.
  let thunder = NaN;
  return left.flatMap((i) => {
    const c = code[i]!;
    if (c < 51) return [];
    const kind = kindOf(c) === "rain" && i - thunder < STORMY ? "storm" : kindOf(c);
    if (kind === "storm") thunder = i;
    return [{ at: (time[i]! - HOUR) * 1000, code: c, kind, chance: precipProb[i] ?? 100, mm: precip?.[i] ?? 0, cm: isSnow(c) ? (snowfall?.[i] ?? 0) : 0 }];
  });
}

/** What gives these hours their name: the danger, else the longer and the more (its share of the hours, by their chances, and of the amount). */
export function mainOf(wet: ReturnType<typeof wetHours>): DayFalls {
  const all = (key: "chance" | "mm" | "cm") => wet.reduce((a, h) => a + h[key], 0) || 1;
  const [chance, mm] = [all("chance"), all("mm")];
  const much = all("cm") >= MUCH_SNOW || wet.filter((h) => isHeavySnow(h.code)).length >= HEAVY_HOURS;
  // A little freezing drizzle, or an hour at 3%, doesn't take a snowstorm's name; the words have both.
  if (wet.some((h) => h.kind === "ice" && (!much || (h.code !== 56 && h.chance >= 10)))) return "ice";
  if (wet.some((h) => h.kind === "storm")) return "storm";
  return much || wet.reduce((a, h) => a + (h.kind === "snow" ? 1 : -1) * (h.chance / chance + h.mm / mm), 0) > 0 ? "snow" : "rain";
}

/** The code for those hours, heavy snow before snow showers; null without any. */
export function codeOf(wet: ReturnType<typeof wetHours>): number | null {
  const main = mainOf(wet);
  const rank = (code: number) => code + (isHeavySnow(code) ? 20 : 0);
  return wet.reduce<number | null>((a, h) => (h.kind === main && rank(h.code) > rank(a ?? 0) ? h.code : a), null);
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
    // A later day's thunder or ice stays, also when none of its hours has it.
    if ((f.daily.precipProbMax[k] ?? 100) < some || (danger(was) && f.daily.time[k]! * 1000 > now)) return was;
    const left = hoursOf(f, k, now);
    // Snow or ice where every hour left is too warm for it: then it's rain.
    const warm = left.length && (isSnow(was!) || isIce(was!)) && left.every((i) => (f.hourly.temp?.[i] ?? 0) > TOO_WARM);
    return own ?? codeOf(wetHours(f, k, now, codes)) ?? (warm ? 61 : was);
  });
  return { ...f, daily: { ...f.daily, code } };
}
