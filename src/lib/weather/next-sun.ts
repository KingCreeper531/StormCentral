import type { Forecast } from "../api/open-meteo";

/** The next sunset or sunrise, today or tomorrow. */
export function nextSun(f: Forecast, now: number): { up: boolean; ms: number } | null {
  const next = (l: readonly (number | null)[]) => l.map((s) => (s ?? 0) * 1000).find((s) => s > now);
  const rise = next(f.daily.sunrise);
  const set = next(f.daily.sunset);
  if (rise == null && set == null) return null;
  return rise != null && (set == null || rise < set) ? { up: true, ms: rise } : { up: false, ms: set! };
}
