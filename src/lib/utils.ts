import { mergeClasses } from "./class-merge";

/** One list of classes, without those that don't hold now (`on && "…"`) and those a later one takes the place of. */
export const cn = (...classes: (string | false | null | undefined | 0 | 0n | "")[]): string => mergeClasses(classes.filter(Boolean).join(" "));

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const round = (v: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

export const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Mean of the finite values in `values`; NaN when there are none. */
export function mean(values: ReadonlyArray<number | null | undefined>): number {
  let sum = 0;
  let n = 0;
  for (const v of values) {
    if (isFiniteNumber(v)) {
      sum += v;
      n++;
    }
  }
  return n ? sum / n : Number.NaN;
}
