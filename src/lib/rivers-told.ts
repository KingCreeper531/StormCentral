import { floodLevel, isOver } from "./alerting/told";
import type { WeatherAlert } from "./api/types";
import { riverOf } from "./rivers";

/**
 * Whether it's told without a sound: the place has another warning for the same river, at another gauge, that was told
 * and is at least as bad, then and now: a flood moves down a river, and a gauge that was told as major and has gone down
 * since must not silence the next one that gets there. It's shown all the same. The two end at different times, and without its own notification the
 * end of the first would look like the end of the flood.
 */
export function toldOfRiver(a: WeatherAlert, listed: readonly WeatherAlert[], levelTold: (b: WeatherAlert) => number | undefined, now: number): boolean {
  const river = riverOf(a)?.river;
  return !!river && listed.some((b) => b !== a && riverOf(b)?.river === river && !isOver(b, now) && Math.min(levelTold(b) ?? -1, floodLevel(b)) >= floodLevel(a));
}
