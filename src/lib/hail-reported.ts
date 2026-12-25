import type { Translator } from "./i18n/core";
import { formatters, type UnitPrefs } from "./weather/units";

// What people reported under storms, by the hail size the radar gave them.

/**
 * From this size on the radar (inches): the usual largest report, and the size that more than one storm in ten had or
 * exceeded. Counted on 2016 to 2025, on 1,389 days opened once (branch question-hail-size, research/hail-size/RESULT.md).
 * Only storms with a hail report: most had none. Below 1.25 there's no line, for a small size on the radar is no all-clear.
 */
const REPORTED = [
  { from: 3, usual: 1.75, more: 2.75 },
  { from: 2.25, usual: 1.25, more: 2 },
  { from: 1.75, usual: 1, more: 1.75 },
  { from: 1.25, usual: 1, more: 1.5 },
] as const;

// People compare hail with coins and balls: whole millimeters, no "44.5".
const hailIn = (inches: number, units: UnitPrefs) => formatters(units).precip(units.precip === "mm" ? Math.round(inches * 25.4) : inches * 25.4).replace(/[.,]0+(?=\D|$)/, "");

/** One line for a storm's card, under the radar's own size, which stays as it is. "One in ten" in words: "1 in 10" beside "1 in" would read as inches. */
export function hailReported(radarIn: number | null, t: Translator, units: UnitPrefs): string | null {
  const r = radarIn == null ? undefined : REPORTED.find((x) => radarIn >= x.from);
  return r ? t("Where hail was reported under storms like this, the largest was usually about {usual}. More than one storm in ten had {more} or larger. Larger hail often goes unreported.", { usual: hailIn(r.usual, units), more: hailIn(r.more, units) }) : null;
}

/**
 * The same for a small size: how many reached 1.5 inches on the radar within half an hour. Of 100 storms with 1 inch 14.1,
 * with 0.75 6.2 (1,389 days opened once, branch question-second-storm, research/second-storm/RESULT.md). With less it was
 * 1, which is left out: it would sound like good news.
 */
export function hailGrows(radarIn: number | null, t: Translator, units: UnitPrefs): string | null {
  if (radarIn == null || radarIn < 0.75 || radarIn >= 1.25) return null;
  const size = hailIn(1.5, units);
  return radarIn >= 1
    ? t("Hail can grow fast: about one storm in seven with this size on radar had {size} or more within half an hour.", { size })
    : t("Hail can grow fast: about one storm in sixteen with this size on radar had {size} or more within half an hour.", { size });
}
