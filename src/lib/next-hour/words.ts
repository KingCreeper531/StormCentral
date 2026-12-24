import type { Translator } from "../i18n/core";
import { stepOf, type NextHourKind, type Told } from "./next-hour";

/** What it can't do, beside everything it says. */
export const NEXT_HOUR_LIMITS = "It rarely sees new storms coming. This is not a warning.";

/** What it says about a place, by a time (`until`, "5:02 PM"). It's never said without NEXT_HOUR_LIMITS nearby. */
export function toldWords(told: Told, kind: NextHourKind, place: string, until: string, t: Translator): string {
  const rain = kind === "rain";
  if (told.state === "outside") return t("It doesn't reach {place}.", { place });
  if (told.state === "unknown") return t("No radar sees {place}, so it can't tell.", { place });
  if (told.state !== "chance") return rain ? t("{place}: rain was already there at the last look.", { place }) : t("{place}: a heavy shower or storm was already there at the last look.", { place });
  const n = told.tenths;
  const step = stepOf(n);
  const p = { place, time: until, n };
  if (!step) return rain ? t("{place}: rain unlikely by {time}, less than 3 in 10.", p) : t("{place}: heavy showers or storms unlikely by {time}, less than 3 in 10.", p);
  if (n === 10) return rain ? t("{place}: rain very likely by {time}, more than 9 in 10.", p) : t("{place}: a heavy shower or storm very likely by {time}, more than 9 in 10.", p);
  if (step.word === "Very likely") return rain ? t("{place}: rain very likely by {time}, about {n} in 10.", p) : t("{place}: a heavy shower or storm very likely by {time}, about {n} in 10.", p);
  if (step.word === "Likely") return rain ? t("{place}: rain likely by {time}, about {n} in 10.", p) : t("{place}: a heavy shower or storm likely by {time}, about {n} in 10.", p);
  return rain ? t("{place}: maybe rain by {time}, about {n} in 10.", p) : t("{place}: maybe a heavy shower or storm by {time}, about {n} in 10.", p);
}

/**
 * How often it was right, from the proof on 35 days of 2026 (research/next-hour/results/proof-2026.md), at places where it wasn't
 * raining (or storming) yet. Whoever changes the network has to count these again.
 */
export const HOW_OFTEN: Record<NextHourKind, readonly string[]> = {
  rain: [
    "Tested on 35 days of 2026, at places where it wasn't raining yet.",
    "Where it said maybe, rain came about 3 or 4 times in 10. Likely: 6 in 10. Very likely: 9 in 10.",
    "1 in 4 places where rain came had no color.",
    "With as many false alarms, it found 72 of 100 places where rain came. Future radar, which only moves the storms along, found 56.",
  ],
  storms: [
    "Tested on 35 days of 2026, at places where there was no heavy shower or storm yet.",
    "Where it said maybe, one came about 3 or 4 times in 10. Likely: 6 in 10. Very likely: 8 in 10.",
    "Nearly half of the places where one came had no color. Of new storms far from any other, it saw about 1 in 8 an hour ahead.",
    "With as many false alarms, it found 60 of 100 places where one came. Future radar, which only moves the storms along, found 40.",
  ],
};
