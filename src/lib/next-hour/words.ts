import type { Translator } from "../i18n/core";
import { precipKind } from "../weather/rain-outlook";
import { oneStop } from "../weather/say-time";
import { stepOf, type NextHourKind, type Told } from "./next-hour";

/** What it can't do, beside everything it says. */
export const NEXT_HOUR_LIMITS = "It rarely sees new storms coming. This is not a warning.";

/** Spanish joins "de" and "el": "antes del vie", when the time comes with its day. */
export const joined = (s: string) => s.replace(/\bde el (?=\p{L})/gu, "del ");

/** Whether it may be snow, by the rule of "Radar in words". Until the temperature is known: in the cold half of the year. */
export function maySnow(tempC: number | null | undefined, now: number): boolean {
  if (tempC == null) return [9, 10, 11, 0, 1, 2, 3].includes(new Date(now).getUTCMonth());
  return precipKind(tempC) !== "rain";
}

/** What a small chance of rain is about: faint echo may be over the place now, and doesn't count (it starts at 20 dBZ). */
const MORE = ["rain, more than drizzle,", "rain or snow, more than drizzle or flurries,"] as const;
const WHAT = { rain: ["rain", "rain or snow"], storms: ["a heavy shower or storm", "heavy rain or snow"] } as const;

/**
 * What it says about a place, by a time (`until`, "5:02 PM"), from the radar at `scan`. It's never said without NEXT_HOUR_LIMITS
 * nearby. `cold`: it may be snow (weather/rain-outlook). A small chance is given as a number, never as "unlikely": storms
 * come there too.
 */
export const toldWords = (told: Told, how: Parameters<typeof toldPlain>[1]): string => oneStop(joined(toldPlain(told, how)));
function toldPlain(told: Told, how: { kind: NextHourKind; cold: boolean; place: string; until: string; scan: string; t: Translator }): string {
  const { kind, cold, place, until, scan, t } = how;
  const small = kind === "rain" && told.state === "chance" && told.tenths < 5;
  const p = { place, time: until, what: t((small ? MORE : WHAT[kind])[cold ? 1 : 0]) };
  if (told.state === "outside") return t("It doesn't reach {place}.", { place });
  if (told.state === "unknown") return t("{place}: no estimate now, too little radar data in the area.", { place });
  if (told.state !== "chance") return t("{place}: {what} there already at {scan}.", { ...p, scan });
  const n = told.tenths;
  const step = stepOf(n)?.word;
  if (n === 0) return t("{place}: {what} by {time}, less than 1 in 10.", p);
  if (n === 10) return t("{place}: {what} very likely by {time}, more than 9 in 10.", p);
  if (!step) return t("{place}: {what} by {time}, about {n} in 10.", { ...p, n });
  if (step === "Maybe") return t("{place}: maybe {what} by {time}, about {n} in 10.", { ...p, n });
  return step === "Likely" ? t("{place}: {what} likely by {time}, about {n} in 10.", { ...p, n }) : t("{place}: {what} very likely by {time}, about {n} in 10.", { ...p, n });
}

/**
 * How often it was right, on the proof's 35 days of 2026, counted at every 2-minute scan
 * (research/next-hour/results/every-scan-2026.md), and inside the lines as they are drawn (as-drawn-2026.md). Whoever changes the network, its table or the steps has to count these again.
 */
export const HOW_OFTEN: Record<NextHourKind, readonly string[]> = {
  rain: [
    "Tested on 35 days of 2026 with every radar picture, 2 minutes apart, at places where it wasn't raining yet.",
    "Where it said maybe, rain came 3 or 4 times in 10. Likely: 6 in 10. Very likely: 9 in 10.",
    "Of 100 places where rain came, 61 to 66 lay inside a line as the map draws it, and 44 on a map of several states.",
    "With as many false alarms it found 68 of 100 places where rain came. Future radar, which only moves the storms along, found 52.",
    "Drizzle and light snow are often too weak for it.",
  ],
  storms: [
    "Tested on 35 days of 2026 with every radar picture, 2 minutes apart, at places without a heavy shower or storm yet.",
    "Where it said maybe, one came 3 or 4 times in 10. Likely: 6 in 10. Very likely: nearly 9 in 10.",
    "Of 100 places where one came, only about 40 lay inside a line or circle as the map draws it. Of 100 with a strong storm, about 62.",
    "Inside the dots one came about 6 times in 10, inside the circles 3 to 4 times, inside the dashes nearly 9 times.",
    "Of new storms far from any other it saw about 1 in 8 an hour ahead.",
    "With as many false alarms it found 55 of 100 places where one came. Future radar, which only moves the storms along, found 36.",
    "Around rotating storms it gives more false alarms than Future radar: 41 of 100 against 35.",
  ],
};
