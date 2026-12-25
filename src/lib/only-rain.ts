/**
 * What may be said of an ordinary storm on its way: one that is told for its rain alone, with no hail, no rotation and
 * no official warning. Counted (branch tornado-together, tools/arrival/RESULT.md: 240 moments of 2021 and 2022, 7,371
 * places told "11 min: heavy rain here, about 2:28 AM"):
 * - Rain is there within 10 minutes of that time at 93 of 100, for lines of up to 15 minutes. Heavy rain, by the app's own
 *   word on the map (50 dBZ), at 4 to 6. So it's a storm with rain near the place, and how hard isn't promised.
 * - Where moderate rain came, it came within 10 minutes of the time told at 78 and 77 of 100 up to 15 minutes ahead, at 60
 *   and 61 from 16 to 30, at 44 and 50 beyond. So a minute and a clock time are said up to 15 minutes. From 16 on it's
 *   "within the hour": rain is there by 60 minutes at 89 and 90 of 100.
 * Hail, rotation and warned storms weren't counted: their words and times stay as they are.
 */
import { stormWarned } from "./rotation-rule";
import type { WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";
import type { IncomingStorm } from "./storm-eta";
import { stormPosition } from "./storm-position";

/** Up to this many minutes ahead a storm's minutes hold. */
export const MINUTES_HOLD = 15;

/** Hail from here on is named (inches). */
const HAIL_IN = 0.5;
/** Nor is one whose hail nobody could look for "only rain", when it's as strong as those that have some (lib/feeds/hail-unseen). */
const LIKE_HAIL_DBZ = 58;

/** By what the radar sees in it. The official warnings are asked apart (`onlyRainAt`). */
export const rainKind = (s: Pick<IncomingStorm, "level" | "maxHailIn" | "maxDbz" | "tvs"> & Pick<Partial<IncomingStorm>, "turns" | "hailUnseen">): boolean =>
  s.level < 2 && !s.tvs && !s.turns && (s.maxHailIn ?? 0) < HAIL_IN && !(s.hailUnseen && (s.maxDbz ?? 0) >= LIKE_HAIL_DBZ);

/** Whether a storm on its way to `place` is told for its rain alone, with these warnings for storms in effect. */
export function onlyRainAt(place: LatLon, warnings: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">[], now: number): (s: IncomingStorm) => boolean {
  const { inside } = stormWarned(warnings, now, true);
  const here = inside(place);
  return (s) => !here && rainKind(s) && !inside(stormPosition(s, place, now));
}

/** Its minutes don't hold: "within the hour". */
export const isVague = (s: { onlyRain?: true }, minutes: number): boolean => !!s.onlyRain && minutes > MINUTES_HOLD;
