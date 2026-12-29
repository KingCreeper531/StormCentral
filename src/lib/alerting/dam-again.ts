/**
 * When a flash flood warning told about before is told again, with a sound, though its tag stays the same: a dam or a levee
 * has failed since, or is about to. That water comes faster and further than the rain's, to people who had decided to stay.
 * Once for each warning. A failure that is only possible is said, but doesn't sound.
 *
 * Android: Dams.java, held to the same answers by dam-again-checks.json. Our server (server/push/news.ts) goes by the same.
 */
import type { WeatherAlert } from "../api/types";
import { damFails } from "./flood-cause";
import { floodLine } from "./said";
import type { News, Told } from "./told";

export const FLASH_FLOOD = "Flash Flood Warning";
const failsIn = (a: WeatherAlert) => a.event === FLASH_FLOOD && damFails(floodLine(a));

/** For `newsFor`: whether it's news again. `known`: the names, with the place, that it was told under. In `rang`: 1 when a dam had failed by then. */
export function damSince(told: Told, a: WeatherAlert, known: readonly string[]): boolean {
  if (a.event !== FLASH_FLOOD) return false;
  const noted = known.map((k) => told.rang?.[k]).filter((r) => r != null);
  const fails = failsIn(a);
  if (noted.length) return fails && !noted.some((r) => r[0] > 0);
  // Told before this was noted: from here on.
  (told.rang ??= {})[known[0]!] = [fails ? 1 : 0, 0];
  return false;
}

/** Notes that this one was shown. */
export function noteDam(told: Told, { a, event, place }: News, now: number) {
  if (a.event !== FLASH_FLOOD) return;
  const key = `${event}@${place}`;
  (told.rang ??= {})[key] = [failsIn(a) || told.rang?.[key]?.[0] ? 1 : 0, now];
}
