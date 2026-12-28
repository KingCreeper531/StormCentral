/** The towns a warned storm reaches, for a list and for the map (lib/path-words has the words for the place itself). */
import type { Translator } from "./i18n/core";
import type { PathTown } from "./storm-path";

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
