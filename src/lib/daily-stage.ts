/**
 * Where the parts of Daily's opening and band stand. The opening is one
 * column with what matters most beside it (the live map under a warning, the
 * hours on a quiet day), and what is left makes the row below. Whatever a
 * person has hidden is simply not in it: the others move up and take the room.
 */

import { haversineKm, type LatLon } from "./geo";

export type StageBlock =
  /** The warning, or the temperature on the sky. */
  | "lead"
  /** Phones only: the storms' times, under the map. In the lead's column otherwise. */
  | "tracking"
  /** The temperature and the day's figures, under a warning. */
  | "now"
  /** Wind, sun, rain and air, on a quiet day. */
  | "facts"
  | "rain"
  | "hours"
  | "map";

export interface StagePlace {
  id: StageBlock;
  /** Counted from 1, as in CSS grids. A phone has one column and no rows. */
  row: number;
  col: number;
  /** Runs to the right edge of the page. */
  last: boolean;
}

export interface StageParts {
  /** phone: one column. medium: two. wide: three, room for the whole band in one row. */
  width: "phone" | "medium" | "wide";
  /** A warning, an approaching storm or "we can't check warnings" leads. */
  storm: boolean;
  /** "Current conditions" is shown here. */
  hero: boolean;
  /** There are figures for the next 3 hours, and they're not hidden. */
  rain: boolean;
  /** Rain or snow falls in them. */
  wet: boolean;
  hours: boolean;
  map: boolean;
}

/** A step on the road, or the town next door: about the same sky, and the same page. */
const SAME_PAGE_KM = 25;

/**
 * Whether the page stays as it stands while the warnings for `place` are on their way: it was arranged there, or
 * nearby, before (`arranged`). An answer that only got old (a phone in a pocket) or a place that moves along with
 * someone is no reason to take the page apart; another town is.
 */
export const staysArranged = (arranged: LatLon | null, place: LatLon) => arranged != null && haversineKm(arranged, place) < SAME_PAGE_KM;

/** The parts in reading order, each with its place. */
export function stagePlan({ width, storm, hero, rain, wet, hours, map }: StageParts): StagePlace[] {
  if (width === "phone") {
    const ids: (StageBlock | false)[] = storm ? ["lead", map && "map", "tracking", hero && "now", hours && "hours", rain && "rain"] : ["lead", hours && "hours", rain && "rain", map && "map"];
    return ids.filter((x) => x !== false).map((id, i) => ({ id, row: i + 1, col: 1, last: true }));
  }
  const big: StageBlock[] = [];
  if (map) big.push("map");
  if (hours) big.splice(storm ? 1 : 0, 0, "hours");
  const [beside, other] = big;
  // On a quiet day "Next rain Sunday" is one of the facts: the bars are for when there's something in them, or nothing else says it.
  const band: StageBlock[] = [];
  if (hero) band.push(storm ? "now" : "facts");
  if (rain && (storm || wet || !hero)) band.push("rain");
  const under: StageBlock[] = [];
  if (other) (width === "medium" && band.length > 1 ? under : band).push(other);

  const row = (ids: StageBlock[], n: number): StagePlace[] => ids.map((id, i) => ({ id, row: n, col: i + 1, last: i === ids.length - 1 }));
  return [...row(beside ? ["lead", beside] : ["lead"], 1), ...row(band, 2), ...row(under, 3)];
}

/**
 * How many of a phone's parts share a box: under a warning (`tall`) all but the rain fill the first screen, else those
 * down to the map. None without a map: nothing stretches, and what a tapped hour says stands right under the hours.
 */
export const firstScreen = (plan: readonly StagePlace[], tall: boolean): number =>
  plan.some((p) => p.id === "map") ? plan.findLastIndex((p) => (tall ? p.id !== "rain" : p.id === "map")) + 1 : 0;
