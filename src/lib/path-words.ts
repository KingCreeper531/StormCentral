/**
 * How a warned storm's times are told, everywhere the same: on the page, on the warning's card, on the map and to a
 * screen reader. The time in the warning is for the middle of the storm, and its strong rain is often there before
 * (counted: lib/storm-path). So the earliest is always "any minute", and a time says what it is.
 */
import type { Translator } from "./i18n/core";
import type { PathTown } from "./storm-path";
import { oneStop } from "./weather/say-time";

/** Outside the warned area "any minute" holds only so far ahead. Of towns told 31 to 60 minutes the storm was there already at 6 of 100, and said that often it would wear out. */
const SOON_MIN = 30;
/** Whether the storm can be there any minute: anywhere the warning covers, else only where it's near. */
export const isSoon = (covered: boolean, minutes: number): boolean => covered || minutes <= SOON_MIN;

/**
 * For the place itself: that it can be here any minute, or (`soon` false, by `isSoon`) only that it may come. `time`: when
 * the storm's middle is level with it, in words ("2:28 AM"); null when the motion line is too old for one.
 */
export const anyMinute = (time: string | null, t: Translator, soon = true): string =>
  oneStop([soon ? t("It can be here any minute.") : t("It may come this way."), time && t("The middle of the storm about {time}.", { time })].filter(Boolean).join(" "));

/** Beside each town. `time`: as above. */
export const townTime = (town: Pick<PathTown, "here">, time: string | null, t: Translator): string => (town.here ? t("now") : time ? t("middle about {time}", { time }) : t("any minute"));

/** So near that no bigger town may push it off a list or a map. */
const NEAR_MIN = 10;
/** For a list or a map that can't name them all: those the storm is at now, then those it's nearly at, then the biggest and the soonest. */
export const nearestFirst = (towns: readonly PathTown[]): PathTown[] => {
  const turn = (x: PathTown) => (x.here ? 0 : x.minutes <= NEAR_MIN ? 1 : 2);
  return [...towns].sort((a, b) => turn(a) - turn(b) || a.size - b.size || a.minutes - b.minutes);
};

/** Callouts per path on the map: the nearest and the biggest towns, so that it stays readable. */
const MAX_CALLOUTS = 8;
export const calledOut = (towns: readonly PathTown[]): PathTown[] => nearestFirst(towns).slice(0, MAX_CALLOUTS);
