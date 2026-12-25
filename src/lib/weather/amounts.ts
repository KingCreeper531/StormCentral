/** Amounts of rain in the reader's unit, as well as they are known. */
import { convertPrecip, type PrecipUnit } from "./units";

export const IN = 25.4;
export const convertBack = (v: number, u: PrecipUnit) => (u === "in" ? v * IN : v);

/** Round figures an amount can stay under, in the reader's unit. */
const STEPS: Record<PrecipUnit, readonly number[]> = { in: [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 20], mm: [2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 300, 500] };
export const under = (mm: number, u: PrecipUnit) => {
  const v = convertPrecip(mm, u) - 1e-6;
  return `${STEPS[u].find((s) => s >= v) ?? STEPS[u].at(-1)!}\u00a0${u}`;
};

/** What a day's rain mostly stays under (mm), `ahead` days from now; never under what the forecast itself has. */
export const dayLimit = (mm: number, ahead: number): number => Math.max(mm, ahead < 3 ? 0.06 * IN + 1.4 * mm : 0.25 * IN + 0.75 * mm);

/** An amount the forecast has, with one figure: more would say it's known better than it is. */
export function rough(mm: number, u: PrecipUnit): string | null {
  const v = convertPrecip(mm, u);
  return v < (u === "in" ? 0.01 : 0.1) ? null : `${Number(v.toPrecision(1))}\u00a0${u}`;
}
