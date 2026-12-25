/**
 * How a warned storm's times are told, everywhere the same: on the page, on the warning's card, on the map and to a
 * screen reader. The time in the warning is for the middle of the storm, and its strong rain is often there before
 * (counted: lib/storm-path). So the earliest is always "any minute", and a time says what it is.
 */
import type { Translator } from "./i18n/core";
import type { PathTown } from "./storm-path";
import { oneStop } from "./weather/say-time";

/** For the place itself. `time`: when the storm's middle is level with it, in words ("2:28 AM"); null when the motion line is too old for one. */
export const anyMinute = (time: string | null, t: Translator): string => (time ? oneStop(t("It can be here any minute. The middle of the storm about {time}.", { time })) : t("It can be here any minute."));

/** Beside each town. `time`: as above. */
export const townTime = (town: Pick<PathTown, "here">, time: string | null, t: Translator): string => (town.here ? t("now") : time ? t("middle about {time}", { time }) : t("any minute"));

/** For a list or a map that can't name them all: the biggest places first, then the soonest. */
export const biggestFirst = (towns: readonly PathTown[]): PathTown[] => [...towns].sort((a, b) => a.size - b.size || a.minutes - b.minutes);
