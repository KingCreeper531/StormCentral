/**
 * Which of another country's warnings speak against an hour outdoors, in the shape lib/warned-hours knows: Angler, UAV and
 * the notes of good hours judge by them as by the US's. For that alone: they go into no list, onto no map, and nobody is
 * notified of them (docs/WORLD-WARNINGS.md). Only types of lib/world are used here, none of its code.
 */
import type { WeatherAlert } from "./api/types";
import { isPast } from "./feeds/true-time";
import type { WorldPlaceNow } from "./world/answers";
import type { Danger, WorldWarning } from "./world/types";

/** Of these an hour outdoors isn't spoiled, or the forecast's own figures say it: as with the US's (lib/warned-hours). "Other" isn't among them: nobody can tell. */
const NOT_OUT_THERE = new Set<Danger>(["heat", "cold", "fog", "drought", "air", "fire", "avalanche"]);

/** Lightning over the water, or beside a drone, leaves no hour good, however mild the country calls it; nor do these. */
const AT_ANY_LEVEL = new Set<Danger>(["thunderstorm", "tornado", "tsunami", "cyclone"]);
/** Also by the issuer's own name: Ecuador's "lluvia tormenta eléctrica" is one of rain by its code. */
const THUNDER = /thunder|lightning|gewitter|tormentas? el[eé]ctrica|orage|雷/i;

/**
 * One to stay off the water and out of the air for: orange or worse by the country's own level; where it gives none, whatever
 * its issuer doesn't call minor or moderate, for without a word nobody knows that it's harmless. One that may have been withdrawn counts as on.
 */
export const spoilsHours = (w: Pick<WorldWarning, "danger" | "level" | "severity" | "names">): boolean => AT_ANY_LEVEL.has(w.danger) || Object.values(w.names).some((name) => THUNDER.test(name)) || (!NOT_OUT_THERE.has(w.danger) && (w.level ? w.level.step >= 2 : !/^(?:Minor|Moderate)$/.test(w.severity)));

/** `named`: its name on a page. A note of a good hour names none. */
export const standIns = ({ warnings }: Pick<WorldPlaceNow, "warnings">, now: number, named: (w: WorldWarning) => string = () => ""): WeatherAlert[] =>
  warnings
    .filter((w) => !w.near && !w.somewhere && spoilsHours(w) && !(w.ends && isPast(Date.parse(w.ends), now)))
    .map((w) => ({ id: w.id, event: named(w), advice: { level: "orange" }, tags: [], headline: null, description: "", sent: w.sent, onset: w.begins ?? undefined, ends: w.ends, expires: "", severity: w.severity, source: "world", rank: 0 }) as unknown as WeatherAlert);
