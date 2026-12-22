import type { Forecast } from "../api/open-meteo";
import { todayIndex } from "./view";

/** Rain (mm of water) the forecast still has for the rest of the place's day. Each hourly amount is for the hour before its time. Null when an hour is missing. */
export function rainToCome(f: Forecast, now: number): number | null {
  const next = f.daily.time[todayIndex(f, now) + 1];
  if (next == null) return null;
  let sum = 0;
  let any = false;
  for (let i = 0; i < f.hourly.time.length; i++) {
    const s = f.hourly.time[i]!;
    if (s * 1000 <= now || s > next) continue;
    const v = f.hourly.precip[i];
    if (v == null) return null;
    sum += v;
    any = true;
  }
  return any ? sum : null;
}
