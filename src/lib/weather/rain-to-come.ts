import type { Forecast } from "../api/open-meteo";
import { todayIndex } from "./day-view";

/** Rain (mm of water) the forecast has from `now` (ms) to `end` (epoch seconds). Each hourly amount is for the hour before its time. Null when an hour is missing. */
function rainUntil(f: Forecast, now: number, end: number): number | null {
  let sum = 0;
  let last = null;
  for (let i = 0; i < f.hourly.time.length; i++) {
    const s = f.hourly.time[i]!;
    if (s * 1000 <= now || s > end) continue;
    const v = f.hourly.precip[i];
    if (v == null) return null;
    sum += v;
    last = s;
  }
  // A forecast that ends sooner has only a part of it.
  return last != null && end - last < 3600 ? sum : null;
}

/** For the rest of the place's day. */
export function rainToCome(f: Forecast, now: number): number | null {
  const next = f.daily.time[todayIndex(f, now) + 1];
  return next == null ? null : rainUntil(f, now, next);
}

/** For the next so many hours, the one we're in included. */
export const rainAhead = (f: Forecast, now: number, hours: number): number | null => rainUntil(f, now, now / 1000 + hours * 3600);

/** So little (mm) that under a warning the forecast may have missed (`Say.noDry`) the amount would promise dry weather: it isn't shown then. */
const LITTLE_MM = 1;
export const isLittle = (mm: number | null | undefined): boolean => mm != null && mm < LITTLE_MM;
