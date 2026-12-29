/** What falls on a day, by name: for the tapped day (forecast-detail) and the morning briefing, on Android too (lib/stored-forecast). */
import type { Forecast } from "../api/forecast-shape";
import { isIce, isStorm } from "../day-chance";
import type { DayFalls } from "../day-code";
import { dayCourse, type DayCourse, type DayRun } from "../day-course";
import type { Vars } from "../i18n/core";
import { precipKind, WET_MM } from "./rain-outlook";
import { rainToCome } from "./rain-to-come";
import { todayIndex } from "./day-view";
import { describeCode } from "./wmo";

export type Falls = "rain" | "snow" | "freezing rain" | "rain or snow" | "rain or freezing rain" | "snow or freezing rain" | "rain, snow or freezing rain";

/** By the code where it names one: a little snow in the rain is still rain. */
export function kindAt(code: number | null | undefined, tempC: number | null | undefined, cm: number | null | undefined): Falls {
  if (code === 68 || code === 69) return "rain or snow";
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

const NAME: Record<DayFalls, string> = { rain: "rain", snow: "snow", mix: "rain and snow", ice: "freezing rain", storm: "thunderstorms" };
const TITLE: Record<DayFalls, string> = { rain: "Rain", snow: "Snow", mix: "Rain and snow", ice: "Freezing rain", storm: "Thunderstorms" };
/** The same at its worst (`DayRun.heavy`); only these three have it. */
const WORST: Partial<Record<DayFalls, readonly [name: string, title: string]>> = { snow: ["heavy snow", "Heavy snow"], ice: ["heavy freezing rain", "Heavy freezing rain"], storm: ["thunderstorms with hail", "Thunderstorms with hail"] };
const FALLS: Record<DayFalls, Falls> = { rain: "rain", snow: "snow", mix: "rain or snow", ice: "freezing rain", storm: "rain" };
/** So many changes are told in order; what comes and goes more often is only named. */
const MOST_RUNS = 3;
/** The first of several things has its time too when it begins later than this from now. */
const SOON_MS = 3_600_000;
const isDanger = (r: DayRun) => r.kind === "ice" || r.kind === "storm" || r.heavy != null;
type T = (text: string, vars?: Vars) => string;
type Clock = (ms: number) => string;
/** Without a likely hour (`DayRun.maybe`). */
const POSSIBLE = { ice: ["freezing rain possible", "heavy freezing rain possible"], storm: ["thunderstorms possible", "thunderstorms with hail possible"] } as const;
const words = (r: DayRun) => (r.maybe ? POSSIBLE[r.kind as "ice" | "storm"][r.heavy === r.at ? 1 : 0] : r.faint ? "a chance of heavy snow" : r.heavy === r.at ? WORST[r.kind]![0] : NAME[r.kind]);
const title = (r: DayRun, t: T) => (r.maybe ? t(words(r)).replace(/^./, (x) => x.toUpperCase()) : t(r.faint ? "A chance of heavy snow" : r.heavy === r.at ? WORST[r.kind]![1] : TITLE[r.kind]));

/** Its worst with its own hour, where that comes later. */
const heavier = (first: string, r: DayRun, t: T, clock: Clock) =>
  !r.faint && r.heavy != null && r.heavy > r.at ? t(r.kind === "storm" ? "{first}, with hail from {time}" : "{first}, heavy from {time}", { first, time: clock(r.heavy) }) : first;
const from = (text: string, first: string, r: DayRun, t: T, clock: Clock) => t(text, { first, then: t(words(r)), time: clock(r.at) });
const begins = (first: string, r: DayRun, t: T, clock: Clock, since: number) => (r.at - since > SOON_MS ? t("{first} from {time}", { first, time: clock(r.at) }) : first);
/** Not told already by one of those before it: its worst is news. */
const isNews = (r: DayRun, i: number, all: readonly DayRun[]) => !all.slice(0, i).some((x) => x.kind === r.kind && x.faint === r.faint && (x.heavy != null || r.heavy == null));

/** Thunder or ice that the day has and none of its hours: "…, thunderstorms possible". */
function withOwn(said: string, code: number | null, runs: readonly DayRun[], t: T): string {
  const own: DayFalls = isStorm(code) ? "storm" : isIce(code!) ? "ice" : "rain";
  return own !== "rain" && !runs.some((r) => r.kind === own) ? t("{first}, {then} possible", { first: said, then: t(NAME[own]) }) : said;
}

/** What comes after what, all of it. */
function inTurn(runs: readonly DayRun[], t: T, clock: Clock, since: number): string {
  const one = runs[0]!;
  if (runs.length <= MOST_RUNS && new Set(runs.map((r) => r.kind)).size === runs.length) return runs.slice(1).reduce((text, r) => heavier(from("{first}, then {then} from {time}", text, r, t, clock), r, t, clock), heavier(begins(title(one, t), one, t, clock, since), one, t, clock));
  // Rain and snow in turn: both, once. Ice, thunder and heavy snow with the time they begin, what's lighter before them by itself.
  const parts = runs.flatMap((r): DayRun[] =>
    r.kind === "mix" ? [{ kind: "rain", at: r.at }, { kind: "snow", at: r.at }] : !r.faint && r.heavy != null && r.heavy > r.at ? [{ ...r, heavy: undefined }, { ...r, at: r.heavy }] : [r],
  );
  const each = parts.filter(isNews);
  // What's only "a chance of" doesn't stand before what is likely.
  const lead = each.find((r) => !r.faint) ?? each[0]!;
  const [plain, danger] = [false, true].map((d) => each.filter((r) => r !== lead && isDanger(r) === d)) as [DayRun[], DayRun[]];
  let said = title(lead, t);
  if (plain.length > 1) said = t("{first}, {then}", { first: said, then: t(words(plain.shift()!)) });
  if (plain.length) said = t("{first} and {then}", { first: said, then: t(words(plain[0]!)) });
  return danger.reduce((text, r) => from("{first}, {then} from {time}", text, r, t, clock), begins(said, lead, t, clock, since));
}

/**
 * "Rain, then snow from 9 AM, heavy from 6 PM": what comes after what, or the day's own `name` when that's all. `since`: now,
 * or a later day's beginning. `clock`: an hour in words, "9 AM". No danger is ever left out: these words read like the whole
 * story. BriefingText.java has the same.
 */
export function dayWords(code: number | null, course: DayCourse | null, name: string, t: T, clock: Clock, since: number): string {
  const runs = course?.runs ?? [];
  if ((code ?? 0) < 51 || !runs.length) return name;
  const one = runs[0]!;
  // The day may have thunder or ice that none of its hours has.
  const alone = one.kind === "rain" || withOwn("", code, runs, t) === "";
  if (runs.length < 2 && !one.maybe && (one.heavy == null || (one.heavy === one.at && one.kind !== "snow")) && alone) return name;
  return withOwn(inTurn(runs, t, clock, since), code, runs, t);
}

/**
 * The same for a notification: closed, it shows some forty letters. What's dangerous stands first, in a sentence of its own:
 * "Freezing rain from noon, heavy snow from 4 PM. Rain from 8 AM." In order where it comes first anyway.
 */
export function noticeWords(code: number | null, course: DayCourse | null, name: string, t: T, clock: Clock, since: number): string {
  const runs = course?.runs ?? [];
  const isMild = (r: DayRun) => !isDanger(r) || !!r.faint;
  const mild = runs.findIndex(isMild);
  const last = runs.findLastIndex((r) => !isMild(r));
  const inOrder = runs.length <= MOST_RUNS && new Set(runs.map((r) => r.kind)).size === runs.length;
  if ((code ?? 0) < 51 || mild < 0 || last < 0 || (inOrder && last < mild)) return dayWords(code, course, name, t, clock, since);
  const parts = runs.flatMap((r): DayRun[] => (r.kind === "snow" && !r.faint && r.heavy != null && r.heavy > r.at ? [{ kind: "snow", at: r.at }, { ...r, at: r.heavy }] : [r]));
  const [first, ...others] = parts.filter((r) => !isMild(r)).filter(isNews) as [DayRun, ...DayRun[]];
  const rest = parts.filter(isMild).filter((r, i, all) => r.kind !== all[i - 1]?.kind || r.faint !== all[i - 1]?.faint);
  const before = rest[0]!.at < first.at;
  const danger = others.reduce(
    (text, r) => heavier(from("{first}, {then} from {time}", text, r, t, clock), r, t, clock),
    heavier(before ? t("{first} from {time}", { first: title(first, t), time: clock(first.at) }) : begins(title(first, t), first, t, clock, since), first, t, clock),
  );
  // Rain that falls already, or soon, and only before it: "Freezing rain from noon. Before that, rain."
  const only = withOwn("", code, runs, t) === "" && before && rest.length === 1 && rest[0]!.at - since <= SOON_MS && !parts.some((r) => isMild(r) && r.at > first.at);
  const then = only ? t("Before that, {what}", { what: t(words(rest[0]!)) }) : inTurn(rest, t, clock, since);
  // A Spanish hour ends in a dot of its own.
  return `${danger}.`.replace(/\.\.$/, ".") + ` ${withOwn(then, code, runs, t)}`;
}
