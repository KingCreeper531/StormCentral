/**
 * What to do in a hurricane or a storm surge, by the weather service's own bulletin: to leave only while it says so. For
 * the page and the lifeboat (warning-advice.ts), the notifications (alerting/engine.ts) and what our server sends. Android
 * has the same in Said.java, and told-what-to-do-checks.json holds both to the same answers: change them together.
 */
import type { WeatherAlert } from "./api/types";

/** The bulletin's sentences, the first that is in it: to leave counts for as long as it's said, and the hurricane's wind isn't there. */
const TELLS = [
  /\b(?:leave|evacuate)(?: immediately)? if (?:an )?evacuation orders? (?:are|is|have been|has been) (?:given|issued)/i,
  /(?:^|[.,;:*-] ?)it(?:'s| is)(?: now)? too late to (?:leave|evacuate)/i,
  /\bmove to (?:an )?upper floors?\b/i,
  /\bdo not venture outside|\bremain sheltered|\bevacuations should be complete|\bnow is the time to (?:urgently )?(?:hide|shelter) from [^.]*wind/i,
];

/**
 * "Window for Hurricane force winds: until early Monday morning", without a beginning: it's blowing. The part for the
 * water can still say to leave then, for hours (Rockport on August 25, 2017, Grand Isle on August 29, 2021).
 */
const BLOWS = /window for hurricane force winds: (?:until|through) /i;

type Bulletin = Pick<WeatherAlert, "event" | "description">;

/** Which of them a hurricane's or a storm surge's bulletin has, from 1; 0 for none, and for any other alert. A push message has only this number ("q"). */
export function tellsIn(a: Bulletin): number {
  if (!/^(?:Storm Surge|Hurricane|Typhoon) Warning$/.test(a.event)) return 0;
  const text = a.description.replace(/\s+/g, " ");
  const blows = BLOWS.test(text);
  return TELLS.findIndex((re, i) => (i || !blows) && re.test(text)) + 1 || (blows ? 4 : 0);
}

/** The same of the newest bulletin that has one, of all that are out for the place. */
export const newestTells = (a: Bulletin & Pick<WeatherAlert, "sent">, listed: readonly WeatherAlert[]): number =>
  [a, ...listed].map((o) => [Date.parse(o.sent), tellsIn(o)] as const).filter((x) => x[1]).sort((x, y) => y[0] - x[0])[0]?.[1] ?? 0;

/** By that number, what we say. Where the bulletin says neither, or its text isn't here, neither do we. */
export const DO_SO = ["Do what officials tell you", "Leave now if you are told to", "Shelter now: it's too late to leave", "Stay inside, away from windows. If water comes in, go to a higher floor", "Shelter inside, away from windows and water"] as const;
