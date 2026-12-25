import { floodLevel, isOver } from "./alerting/told";
import type { WeatherAlert } from "./api/types";
import { riverOf } from "./rivers";

/**
 * Whether it's told without a sound: the place has another warning for the same river, at another gauge, that was told
 * and is at least as bad. It's shown all the same. The two end at different times, and without its own notification the
 * end of the first would look like the end of the flood.
 */
export function toldOfRiver(a: WeatherAlert, listed: readonly WeatherAlert[], levelTold: (b: WeatherAlert) => number | undefined, now: number): boolean {
  const river = riverOf(a)?.river;
  return !!river && listed.some((b) => b !== a && riverOf(b)?.river === river && !isOver(b, now) && (levelTold(b) ?? -1) >= floodLevel(a));
}
