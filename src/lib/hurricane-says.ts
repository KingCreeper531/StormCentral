/**
 * What to do in a hurricane or a storm surge, by the weather service's own bulletin: to leave only while it says so. For
 * the page and the lifeboat (warning-advice.ts), the notifications (alerting/engine.ts) and what our server sends. Android
 * has the same in Said.java, and told-what-to-do-checks.json holds both to the same answers: change them together.
 */
import type { WeatherAlert } from "./api/types";

/** The bulletin's sentences, the first that is in it: to leave counts for as long as it's said at all. */
const TELLS = [
  /\b(?:leave|evacuate)(?: immediately)? if (?:an )?evacuation orders? (?:are|is|have been|has been) (?:given|issued)/i,
  /(?:^|[.,;:*-] ?)it(?:'s| is)(?: now)? too late to (?:leave|evacuate)/i,
  /\bmove to (?:an )?upper floors?\b/i,
  /\bdo not venture outside|\bremain sheltered|\bevacuations should be complete|\bnow is the time to shelter from [^.]*wind/i,
];

type Bulletin = Pick<WeatherAlert, "event" | "description">;

/** Which of them a hurricane's or a storm surge's bulletin has, from 1; 0 for none, and for any other alert. A push message has only this number ("q"). */
export const tellsIn = (a: Bulletin): number => (/^(?:Storm Surge|Hurricane|Typhoon) Warning$/.test(a.event) ? TELLS.findIndex((re) => re.test(a.description.replace(/\s+/g, " "))) + 1 : 0);

/** The same of the newest bulletin that has one, of all that are out for the place. */
export const newestTells = (a: Bulletin & Pick<WeatherAlert, "sent">, listed: readonly WeatherAlert[]): number =>
  [a, ...listed].map((o) => [Date.parse(o.sent), tellsIn(o)] as const).filter((x) => x[1]).sort((x, y) => y[0] - x[0])[0]?.[1] ?? 0;

/** By that number, a sentence it is read from again. */
export const TOLD_TO = ["", "Leave if evacuation orders are given.", "It is too late to leave.", "Move to upper floors.", "Remain sheltered."];

/** By that number, what we say. Where the bulletin says neither, or its text isn't here, neither do we. */
export const DO_SO = ["Do what officials tell you", "Leave now if you are told to", "Shelter now: it's too late to leave", "Stay inside, away from windows. If water comes in, go to a higher floor", "Shelter inside, away from windows and water"] as const;
