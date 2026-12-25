/** What a day brings, in order: "Rain, then snow from 9 AM" (the words are in lib/weather/day-rain). */
import { chanceIn, isStorm } from "./day-chance";
import { codeOf, isHeavySnow, LIKELY, mainOf, wetHours, type DayFalls, type Days, type WetHour } from "./day-code";

export interface DayRun {
  kind: DayFalls;
  /** When it begins (ms). */
  at: number;
  /** When its worst begins (ms), if it has any: heavy snow, heavy freezing rain, hail in the thunderstorms. */
  heavy?: number;
  /** Heavy snow with so small a chance that it's only "a chance of". */
  faint?: true;
  /** Ice or thunder that's likely in no hour of the day, nor in all of them together: "freezing rain possible". */
  maybe?: true;
}
export interface DayCourse {
  /** The day's own weather code. */
  code: number;
  /** One after the other; the first may have begun already. */
  runs: DayRun[];
}

const HOUR_MS = 3_600_000;
/** The only hour of its kind, unlikely and with less snow (cm), isn't a change of the weather. */
const SOME_SNOW = 1;
/** Heavy freezing rain, heavy snow, and thunderstorms with hail. */
const isWorst = (code: number) => [67, 75, 86, 96, 99].includes(code);

/** Null when nothing falls in the hours left, or a part of them isn't known. */
export function dayCourse(f: Days & Parameters<typeof chanceIn>[0], k: number, now: number): DayCourse | null {
  const wet = wetHours(f, k, now);
  const code = codeOf(wet);
  if (code == null) return null;
  const main = mainOf(wet);
  /** Whether what falls is worth a word: several hours count together, also when something else falls between them. */
  const told = (kind: DayFalls) => {
    const all = wet.filter((h) => h.kind === kind);
    return kind === main || kind === "storm" || kind === "ice" || all.length > 1 || all.some((h) => h.chance >= LIKELY || h.cm >= SOME_SNOW || isHeavySnow(h.code));
  };
  /** Hours of the same after one another, dry ones between them left out. */
  const runs = wet.filter((h) => told(h.kind)).reduce<WetHour[][]>((list, h) => {
    const last = list.at(-1)?.[0];
    if (last?.kind === h.kind && last.faint === h.faint) list.at(-1)!.push(h);
    else list.push([h]);
    return list;
  }, []);
  /** Neither an hour of it nor all of them together, as the page's heading reckons it. Rain between the thunder doesn't count. */
  const maybe = (kind: DayFalls) => {
    const own = wet.filter((h) => h.kind === kind && (kind === "ice" || (kind === "storm" && isStorm(h.code))));
    return own.length > 0 && !own.some((h) => h.chance >= LIKELY) && (chanceIn(f, own.map((h) => f.hourly.time.indexOf(h.at / 1000 + 3600))) ?? 0) < LIKELY;
  };
  // An hour of rain right before the thunder is the storm's own.
  const real = runs.filter((r, i) => !(r.length === 1 && r[0]!.kind === "rain" && (r[0]!.chance < LIKELY || !maybe("storm")) && runs[i + 1]?.[0]!.kind === "storm" && runs[i + 1]![0]!.at - r[0]!.at === HOUR_MS));
  return {
    code,
    runs: real.map((hours) => {
      const heavy = hours.find((h) => isWorst(h.code))?.at;
      return { kind: hours[0]!.kind, at: hours[0]!.at, ...(heavy != null && { heavy }), ...(hours[0]!.faint && { faint: true as const }), ...(maybe(hours[0]!.kind) && { maybe: true as const }) };
    }),
  };
}
