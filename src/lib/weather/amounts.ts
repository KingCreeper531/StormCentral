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

/** An amount the forecast has, no finer than it's known: one figure, from 1 in on quarters and halves, from 10 mm on fives. `up`: never less than it has. */
export function rough(mm: number, u: PrecipUnit, up = false): string | null {
  const v = convertPrecip(mm, u);
  if (v < (u === "in" ? 0.01 : 0.1)) return null;
  const step = u === "in" ? (v < 0.95 ? 0 : v < 3 ? 0.25 : 0.5) : v < 9.5 ? 0 : 5;
  const figure = step ? (up ? Math.ceil(v / step - 1e-6) : Math.round(v / step)) * step : Number(v.toPrecision(1));
  return `${figure}\u00a0${u}`;
}
