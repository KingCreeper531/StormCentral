/** What a day brings, in order: "Rain, then snow from 9 AM" (the words are in lib/weather/day-rain). */
import { codeOf, isHeavySnow, mainOf, wetHours, type DayFalls, type Days } from "./day-code";

export interface DayRun {
  kind: DayFalls;
  /** When it begins (ms). */
  at: number;
  /** Snow with an hour or more of heavy snow in it. */
  heavy?: true;
}
export interface DayCourse {
  /** The day's own weather code. */
  code: number;
  /** One after the other; the first may have begun already. */
  runs: DayRun[];
}

/** A single hour under this chance (%) isn't a change of the weather. */
const LIKELY = 50;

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
  const real = together(wet.map((h) => ({ kind: h.kind, at: h.at, hours: [h] }))).filter(({ kind, hours }) => kind === main || kind === "storm" || kind === "ice" || hours.length > 1 || hours[0]!.chance >= LIKELY || isHeavySnow(hours[0]!.code));
  return { code, runs: together(real).map(({ kind, at, hours }) => ({ kind, at, ...(hours.some((h) => isHeavySnow(h.code)) && { heavy: true as const }) })) };
}
