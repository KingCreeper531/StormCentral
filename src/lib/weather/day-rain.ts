/** What falls on a day, by name: for the tapped day (forecast-detail) and the morning briefing, on Android too (lib/stored-forecast). */
import type { Forecast } from "../api/forecast-shape";
import { isIce, isStorm } from "../day-chance";
import type { DayFalls } from "../day-code";
import { dayCourse, type DayCourse, type DayRun } from "../day-course";
import type { Vars } from "../i18n/core";
import { precipKind, WET_MM } from "./rain-outlook";
import { rainToCome } from "./rain-to-come";
import { todayIndex } from "./view";
import { describeCode } from "./wmo";

export type Falls = "rain" | "snow" | "freezing rain" | "rain or snow" | "rain or freezing rain" | "snow or freezing rain" | "rain, snow or freezing rain";

/** By the code where it names one: a little snow in the rain is still rain. */
export function kindAt(code: number | null | undefined, tempC: number | null | undefined, cm: number | null | undefined): Falls {
  if (code === 68) return "rain or snow";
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
  // The chance is for all of it: 99% of rain and an hour of ice at 25% aren't 99% of freezing rain.
  const has = [kind, ...(dayCourse(f, i, now)?.runs.map((r) => FALLS[r.kind]) ?? [])];
  const [rain, snow, ice] = [has.some((x) => x.startsWith("rain")), has.some((x) => x.endsWith("snow")), has.includes("freezing rain")];
  return { kind: rain && snow ? (ice ? "rain, snow or freezing rain" : "rain or snow") : !ice ? kind : rain ? "rain or freezing rain" : snow ? "snow or freezing rain" : kind, snows };
}

/** Whether the forecast has rain, snow or thunder for day `i`, today only what's to come: then "none expected" would be too much, whatever the chance. */
export function maybeWet(f: Forecast, i: number, now: number): boolean {
  const mm = i === todayIndex(f, now) ? rainToCome(f, now) : f.daily.precipSum[i];
  return (mm ?? 0) >= WET_MM || isStorm(f.daily.code[i]);
}

const NAME: Record<DayFalls, string> = { rain: "rain", snow: "snow", ice: "freezing rain", storm: "thunderstorms" };
const TITLE: Record<DayFalls, string> = { rain: "Rain", snow: "Snow", ice: "Freezing rain", storm: "Thunderstorms" };
const FALLS: Record<DayFalls, Falls> = { rain: "rain", snow: "snow", ice: "freezing rain", storm: "rain" };
/** So many changes are told in order; what comes and goes more often is only named. */
const MOST_RUNS = 3;
const isDanger = (r: DayRun) => r.kind !== "rain" && (r.kind !== "snow" || r.heavy != null);
const words = (r: DayRun, names: Record<DayFalls, string>) => (r.heavy === r.at ? (names === TITLE ? "Heavy snow" : "heavy snow") : names[r.kind]);

/**
 * "Rain, then snow from 9 AM, heavy from 6 PM": what comes after what, or the day's own `name` when that's all. `clock`: an
 * hour in words, "9 AM". No kind that falls is ever left out: these words read like the whole story. BriefingText.java has the same.
 */
export function dayWords(code: number | null, course: DayCourse | null, name: string, t: (text: string, vars?: Vars) => string, clock: (ms: number) => string): string {
  const runs = course?.runs ?? [];
  if ((code ?? 0) < 51 || !runs.length) return name;
  // The day may have thunder or ice that none of its hours has.
  const own: DayFalls = isStorm(code) ? "storm" : isIce(code!) ? "ice" : "rain";
  const more = own !== "rain" && !runs.some((r) => r.kind === own);
  if (runs.length < 2 && runs[0]!.heavy == null && (!more || runs[0]!.kind === "rain")) return name;
  const from = (text: string, first: string, r: DayRun) => t(text, { first, then: t(words(r, NAME)), time: clock(r.at) });
  const heavier = (first: string, r: DayRun) => (r.heavy != null && r.heavy > r.at ? t("{first}, heavy from {time}", { first, time: clock(r.heavy) }) : first);
  let said: string;
  if (runs.length <= MOST_RUNS && new Set(runs.map((r) => r.kind)).size === runs.length) said = runs.slice(1).reduce((text, r) => heavier(from("{first}, then {then} from {time}", text, r), r), heavier(t(words(runs[0]!, TITLE)), runs[0]!));
  else {
    // Rain and snow in turn: both, once. Ice, thunder and heavy snow with the time they begin, light snow before it by itself.
    const parts = runs.flatMap((r) => (r.heavy != null && r.heavy > r.at ? [{ kind: r.kind, at: r.at }, { ...r, at: r.heavy }] : [r]));
    const each = parts.filter((r, i) => !parts.slice(0, i).some((x) => x.kind === r.kind && (x.heavy != null || r.heavy == null)));
    const [plain, danger] = [false, true].map((d) => each.slice(1).filter((r) => isDanger(r) === d)) as [DayRun[], DayRun[]];
    said = t(words(each[0]!, TITLE));
    if (plain.length > 1) said = t("{first}, {then}", { first: said, then: t(words(plain.shift()!, NAME)) });
    if (plain.length) said = t("{first} and {then}", { first: said, then: t(words(plain[0]!, NAME)) });
    said = danger.reduce((text, r) => from("{first}, {then} from {time}", text, r), said);
  }
  return more ? t("{first}, {then} possible", { first: said, then: t(NAME[own]) }) : said;
}
