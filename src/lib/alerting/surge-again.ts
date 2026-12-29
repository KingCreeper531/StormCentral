/**
 * When a storm surge warning told about before is told again, with a sound: the water told of is much higher now. Its
 * danger has no levels (told.ts), and in 2022 Fort Myers Beach went from 7 feet to 18 in a day without one.
 *
 * With a sound: three feet or more above the highest that already had one, or above nine feet for the first time, and not
 * within six hours of the last. A lower one never.
 *
 * Android: Surges.java, held to the same answers by surge-again-checks.json. Our server (server/push/news.ts) goes by the
 * same, by zone.
 */
import type { WeatherAlert } from "../api/types";
import { damSince, noteDam } from "./dam-again";
import { surgeIn } from "./said";
import type { News, Rang, Told } from "./told";

const RISE = 3;
/** The weather service's highest step: "greater than 9 feet above ground". */
const DEADLY = 9;
export const AGAIN_MS = 6 * 3_600_000;

/** The most that it says the water may be above the ground, in feet; 0 where it doesn't say. */
export const feetIn = (a: WeatherAlert) => Number(surgeIn(a)?.high ?? 0);

/** `rang`: the highest that was told with a sound, 0 when none was said, and when the last sound was. */
export const isMuchHigher = (feet: number, [highest, at]: Rang, now: number) =>
  now - at >= AGAIN_MS && ((highest > 0 && feet - highest >= RISE) || (feet > DEADLY && highest <= DEADLY));

/** For `newsFor`: whether it's news again. `known`: the names, with the place, that it was told under. */
export function hasRisen(told: Told, a: WeatherAlert, known: readonly string[], now: number): boolean {
  if (damSince(told, a, known)) return true;
  const feet = feetIn(a);
  if (!feet) return false;
  const rang = known.map((k) => told.rang?.[k]).filter((r) => r != null).sort((x, y) => y[1] - x[1])[0];
  if (rang) return isMuchHigher(feet, rang, now);
  // Told before this was noted: from here on.
  (told.rang ??= {})[known[0]!] = [feet, 0];
  return false;
}

/** Notes that this one had a sound (a flash flood's: dam-again.ts). `named`: it was told by itself, with how high the water comes. */
export function noteSurge(told: Told, news: News, now: number, named = true) {
  noteDam(told, news, now);
  const { a, event, place } = news;
  if (a.event !== "Storm Surge Warning") return;
  const key = `${event}@${place}`;
  (told.rang ??= {})[key] = [Math.max(named ? feetIn(a) : 0, told.rang?.[key]?.[0] ?? 0), now];
}
