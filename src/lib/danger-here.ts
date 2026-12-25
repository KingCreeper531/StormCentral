import { inEffect } from "./alerts";
import { startsAt } from "./alert-when";
import { endsAt } from "./alerting/told";
import type { WeatherAlert } from "./api/types";
import { isOver } from "./opening";
import { slabLevel } from "./warning-advice";

/**
 * The warning to act on right away (red or orange, `slabLevel`) that's in effect for the place in the hour from `hour`,
 * if there is one. Nothing calls such an hour good for flying or fishing, whatever wind and moon say.
 */
export function dangerAt(alerts: WeatherAlert[], hour: number, now: number): WeatherAlert | undefined {
  // The hour that's going on: by its end the warning may be over, but not yet.
  const from = Math.max(hour, now);
  return inEffect(alerts, now)
    .filter((a) => slabLevel(a) && !isOver(a) && startsAt(a, hour === from ? hour + 3_600_000 - 1 : from) == null && (from === now || !(endsAt(a) <= from)))
    .sort((a, b) => Number(slabLevel(b) === "red") - Number(slabLevel(a) === "red") || b.rank - a.rank)[0];
}
