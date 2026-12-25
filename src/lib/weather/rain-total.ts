import type { Forecast } from "../api/open-meteo";
import { todayIndex } from "./day-view";
import { rainUntil } from "./rain-to-come";

/** For the rest of the place's day. */
export function rainToCome(f: Forecast, now: number): number | null {
  const next = f.daily.time[todayIndex(f, now) + 1];
  return next == null ? null : rainUntil(f, now, next);
}
