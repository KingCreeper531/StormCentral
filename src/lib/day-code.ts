/**
 * What a day is called. Open-Meteo's code for a day is its highest hour's, and snow's are higher than rain's: one hour of
 * snow made a day of rain "Snow", at 61 °F. So a day has the name of what falls longest and most in what's left of it;
 * thunder and freezing rain lead however short they are. What comes after what is in lib/day-course.
 *
 * Runs in the Android background runner too.
 */
import type { Forecast } from "./api/forecast-shape";
import { isIce, isStorm } from "./day-chance";

export type DayFalls = "rain" | "snow" | "ice" | "storm";
export type Days = { hourly: Pick<Forecast["hourly"], "time" | "code" | "precipProb"> & Partial<Pick<Forecast["hourly"], "precip">>; daily: Pick<Forecast["daily"], "time"> };

const HOUR = 3600;
const kindOf = (code: number): DayFalls => (isStorm(code) ? "storm" : isIce(code) ? "ice" : (code >= 71 && code <= 77) || code > 84 ? "snow" : "rain");

const danger = (code: number) => isStorm(code) || isIce(code);

/** The hours of rain and snow that day `k` still has at `now` (ms), each from when it begins; none when a part of its hours isn't known. */
export function wetHours(f: Days, k: number, now: number) {
  const { time, code, precipProb, precip } = f.hourly;
  const start = f.daily.time[k]!;
  const end = f.daily.time[k + 1] ?? start + 24 * HOUR;
  // Each hour's rain is what falls up to its time.
  const wet = time.flatMap((s, i) => {
    const c = code[i] ?? 0;
    return c > 50 && s > start && s <= end && s * 1000 > now && time.at(-1)! >= end - HOUR ? [{ at: (s - HOUR) * 1000, code: c, kind: kindOf(c), chance: precipProb[i] ?? 100, mm: precip?.[i] ?? 0 }] : [];
  });
  // Rain belongs to a day's thunderstorms.
  if (wet.some((h) => h.kind === "storm")) for (const h of wet) if (h.kind === "rain") h.kind = "storm";
  return wet;
}

/** What gives these hours their name: the danger, else the longer and the more (its share of the hours, by their chances, and of the amount). */
export function mainOf(wet: ReturnType<typeof wetHours>): DayFalls {
  const all = (key: "chance" | "mm") => wet.reduce((a, h) => a + h[key], 0) || 1;
  const [chance, mm] = [all("chance"), all("mm")];
  const snows = wet.reduce((a, h) => a + (h.kind === "snow" ? 1 : -1) * (h.chance / chance + h.mm / mm), 0) > 0;
  return (["storm", "ice"] as const).find((d) => wet.some((h) => h.kind === d)) ?? (snows ? "snow" : "rain");
}

/** The code for those hours; null without any. */
export function codeOf(wet: ReturnType<typeof wetHours>): number | null {
  const main = mainOf(wet);
  return wet.reduce<number | null>((a, h) => (h.kind === main ? Math.max(a ?? 0, h.code) : a), null);
}

/**
 * The forecast with each day's code from its hours, today's from those still to come. Days without hours of rain or snow
 * keep theirs, and so do those with a smaller chance than `some`, all but for thunder and ice.
 */
export function withDayCodes<F extends Days & { daily: Pick<Forecast["daily"], "code" | "precipProbMax"> }>(f: F, now: number, some: number): F {
  const code = f.daily.code.map((was, k) => {
    const own = codeOf(wetHours(f, k, now));
    // A later day's thunder or ice stays, also when none of its hours has it.
    return own == null || (!danger(own) && ((f.daily.precipProbMax[k] ?? 100) < some || (danger(was ?? 0) && f.daily.time[k]! * 1000 > now))) ? was : own;
  });
  return { ...f, daily: { ...f.daily, code } };
}
