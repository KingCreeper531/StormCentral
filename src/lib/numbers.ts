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
