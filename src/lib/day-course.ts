/** What a day brings, in order: "Rain, then snow from 9 AM" (the words are in lib/weather/day-rain). */
import { codeOf, isHeavySnow, mainOf, wetHours, type DayFalls, type Days } from "./day-code";

export interface DayRun {
  kind: DayFalls;
  /** When it begins (ms). */
  at: number;
  /** When its first hour of heavy snow begins (ms), if it has any. */
  heavy?: number;
}
export interface DayCourse {
  /** The day's own weather code. */
  code: number;
  /** One after the other; the first may have begun already. */
  runs: DayRun[];
}

/** The only hour of its kind, under this chance (%) and with less snow (cm), isn't a change of the weather. */
const LIKELY = 50;
const SOME_SNOW = 1;

/** Null when nothing falls in the hours left, or a part of them isn't known. */
export function dayCourse(f: Days, k: number, now: number): DayCourse | null {
  const wet = wetHours(f, k, now);
  const code = codeOf(wet);
  if (code == null) return null;
  const main = mainOf(wet);
  /** Hours of the same after one another, dry ones between them left out. */
  const together = (list: (DayRun & { hours: typeof wet })[]) =>
    list.reduce<typeof list>((runs, r) => {
      const last = runs.at(-1);
      if (last?.kind === r.kind) last.hours = [...last.hours, ...r.hours];
      else runs.push({ ...r });
      return runs;
    }, []);
  /** Whether what falls is worth a word: several hours count together, also when something else falls between them. */
  const told = (kind: DayFalls) => {
    const all = wet.filter((h) => h.kind === kind);
    return kind === main || kind === "storm" || kind === "ice" || all.length > 1 || all.some((h) => h.chance >= LIKELY || h.cm >= SOME_SNOW || isHeavySnow(h.code));
  };
  const runs = together(wet.filter((h) => told(h.kind)).map((h) => ({ kind: h.kind, at: h.at, hours: [h] })));
  return {
    code,
    runs: runs.map(({ kind, at, hours }) => {
      const heavy = hours.find((h) => isHeavySnow(h.code))?.at;
      return { kind, at, ...(heavy != null && { heavy }) };
    }),
  };
}
