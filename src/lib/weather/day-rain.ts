/** What falls on a day, by name: for the tapped day (forecast-detail) and the morning briefing, on Android too (lib/stored-forecast). */
import type { Forecast } from "../api/forecast-shape";
import { isStorm } from "../day-chance";
import { precipKind, WET_MM } from "./rain-outlook";
import { rainToCome } from "./rain-total";
import { todayIndex } from "./day-view";
import { describeCode } from "./wmo";

export type Falls = "rain" | "snow" | "freezing rain" | "rain or snow";

/** By the code where it names one: a little snow in the rain is still rain. */
export function kindAt(code: number | null | undefined, tempC: number | null | undefined, cm: number | null | undefined): Falls {
  const { scene } = describeCode(code);
  if (scene === "freezing") return "freezing rain";
  if (scene === "snow") return "snow";
  if (scene === "rain" || scene === "drizzle" || scene === "storm" || scene === "hail") return "rain";
  const kind = (cm ?? 0) > 0 ? "snow" : precipKind(tempC);
  return kind === "mix" ? "rain or snow" : kind;
}

/** What day `i` brings, if anything; `snows`: mostly snow. */
export function dayFalls(f: Forecast, i: number): { kind: Falls; snows: boolean } {
  const { time, snowfall, precip } = f.hourly;
  const start = f.daily.time[i]!;
  const end = f.daily.time[i + 1] ?? start + 86_400;
  const total = (s: readonly (number | null)[]) => time.reduce((sum, x, j) => sum + (x > start && x <= end ? (s[j] ?? 0) : 0), 0);
  // 7 mm of water are about 10 cm of snow. A flake or two in a day of rain doesn't make it a day of snow.
  const snows = total(snowfall) / 0.7 > 0.2 * total(precip);
  return { kind: kindAt(f.daily.code[i], f.daily.tMax[i], snows ? 1 : 0), snows };
}

/** Whether the forecast has rain, snow or thunder for day `i`, today only what's to come: then "none expected" would be too much, whatever the chance. */
export function maybeWet(f: Forecast, i: number, now: number): boolean {
  const mm = i === todayIndex(f, now) ? rainToCome(f, now) : f.daily.precipSum[i];
  return (mm ?? 0) >= WET_MM || isStorm(f.daily.code[i]);
}
