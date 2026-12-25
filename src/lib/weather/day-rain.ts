/** What falls on a day, by name: for the tapped day (forecast-detail) and the morning briefing, on Android too (lib/stored-forecast). */
import type { Forecast } from "../api/forecast-shape";
import { isStorm } from "../day-chance";
import type { DayFalls } from "../day-code";
import { dayCourse, type DayCourse } from "../day-course";
import type { Vars } from "../i18n/core";
import { skyName } from "./hour-row";
import { precipKind, WET_MM } from "./rain-outlook";
import { rainToCome } from "./rain-to-come";
import { todayIndex } from "./view";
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

/** What day `i` still brings, if anything; `snows`: mostly snow. */
export function dayFalls(f: Forecast, i: number, now: number): { kind: Falls; snows: boolean } {
  const { time, snowfall, precip } = f.hourly;
  const start = f.daily.time[i]!;
  const end = f.daily.time[i + 1] ?? start + 86_400;
  const total = (s: readonly (number | null)[]) => time.reduce((sum, x, j) => sum + (x > start && x <= end && x * 1000 > now ? (s[j] ?? 0) : 0), 0);
  // 7 mm of water are about 10 cm of snow. A flake or two in a day of rain doesn't make it a day of snow.
  const snows = total(snowfall) / 0.7 > 0.2 * total(precip);
  const kind = kindAt(f.daily.code[i], f.daily.tMax[i], snows ? 1 : 0);
  const both = kind !== "freezing rain" && (["rain", "snow"] as const).every((k) => dayCourse(f, i, now)?.runs.some((r) => r.kind === k || (k === "rain" && r.kind === "storm")));
  return { kind: both ? "rain or snow" : kind, snows };
}

/** Whether the forecast has rain, snow or thunder for day `i`, today only what's to come: then "none expected" would be too much, whatever the chance. */
export function maybeWet(f: Forecast, i: number, now: number): boolean {
  const mm = i === todayIndex(f, now) ? rainToCome(f, now) : f.daily.precipSum[i];
  return (mm ?? 0) >= WET_MM || isStorm(f.daily.code[i]);
}

const NAME: Record<DayFalls, string> = { rain: "rain", snow: "snow", ice: "freezing rain", storm: "thunderstorms" };
const TITLE: Record<DayFalls, string> = { rain: "Rain", snow: "Snow", ice: "Freezing rain", storm: "Thunderstorms" };
/** So many changes are told in order; what comes and goes more often is only named. */
const MOST_RUNS = 3;

/** "Rain, then snow from 9 AM": the day's name, with what comes after it. `clock`: an hour in words, "9 AM". */
export function dayWords(code: number | null, course: DayCourse | null, t: (text: string, vars?: Vars) => string, clock: (ms: number) => string): string {
  const runs = course?.runs ?? [];
  if (runs.length < 2 || (code ?? 0) < 51) return t(skyName(code));
  const kinds = [...new Set(runs.map((r) => r.kind))];
  if (runs.length > MOST_RUNS || kinds.length < runs.length) {
    // Rain, a while of ice, rain: when the danger begins. Rain and snow in turn: both.
    const danger = runs.find((r) => r.kind === "ice" || r.kind === "storm");
    const other = kinds.find((k) => k !== (danger?.kind ?? kinds[0]))!;
    if (danger && danger !== runs[0]) return t("{first}, {then} from {time}", { first: t(TITLE[runs[0]!.kind]), then: t(NAME[danger.kind]), time: clock(danger.at) });
    return t("{first} and {then}", { first: t(TITLE[danger?.kind ?? kinds[0]!]), then: t(NAME[other]) });
  }
  return runs.slice(1).reduce((text, r) => t("{first}, then {then} from {time}", { first: text, then: t(NAME[r.kind]), time: clock(r.at) }), t(TITLE[runs[0]!.kind]));
}
