/**
 * Whether anyone may read that no official warning is out for a place. One rule, asked by every page: "none" needs two
 * lists that are here, recent and whole, the place's own (it alone has what is out for a whole county or zone) and the
 * country's (it alone has a warning whose edge is right beside). What isn't known is never the same as none.
 */
import { alertCategory, hasEnded, withoutCopies } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { distanceToGeometryKm, geometryContains, type LatLon } from "./geo";
import { byDanger } from "./warning-advice";

const MIN = 60_000;
/** An answer older than this isn't about "right now": the pages with a storm ask every minute, so by then asking fails. */
export const NOW_MS = 2 * MIN;
/** And one older than this says nothing of now, not even as the last check's word. */
const LAST_MS = 10 * MIN;
/** A place this near to a warned area's edge isn't told that there's none: a phone's own position can be off by as much. */
export const BESIDE_KM = 2;
/** Ten miles: from here a warning's edge is told of (components/opening/near-warning). */
export const NEAR_KM = 16;

/** A list of warnings as a page has it. */
export interface WarningList {
  /** All that was in it, also what has ended since. */
  alerts: readonly WeatherAlert[];
  /** Until when it's known to be right, epoch ms; 0 for never. */
  at: number;
  /** It can tell that there's none: here, from the weather service itself, nothing left out, and not from before the device slept. */
  whole: boolean;
}

export type NoneOut =
  /** By lists from just now. `at`: the older one's time. */
  | { is: "none"; at: number }
  /** By the last ones, up to ten minutes old, and nothing in them has ended since. */
  | { is: "was"; at: number }
  /** Right beside the place, the most dangerous first: nobody should hear "none" there. */
  | { is: "beside"; alerts: WeatherAlert[] }
  /** The place's own warning ended after the last check: whether a new one followed, nobody here knows. */
  | { is: "ran"; alert: WeatherAlert; until: number; at: number }
  /** `own`: the place's own list knows of none, and only the country's can't say. */
  | { is: "unknown"; own: boolean };

/** A warning in the everyday sense: at sea too, and by the authorities. A watch, an advisory or a statement isn't one. */
export function isOfficialWarning(a: Pick<WeatherAlert, "event" | "category">): boolean {
  if (/\bWarning$|\bEmergency$|^Civil Emergency Message$|^Evacuation Immediate$/i.test(a.event)) return true;
  return (a.category ?? alertCategory(a.event)) === "warning";
}

const endOf = (a: WeatherAlert) => Date.parse(a.ends ?? a.expires);

/**
 * `own`: the place's list, as its answer had it. `country`: the whole country's, with every other warning the page
 * knows of. `here`: those in effect at the place, from any list. `counts` leaves out tests, cancelled and unofficial ones.
 */
export function noneOut({ own, country, here = [] }: { own: WarningList; country: WarningList; here?: readonly WeatherAlert[] }, place: LatLon, now: number, counts: (a: WeatherAlert) => boolean): NoneOut {
  const all = [...own.alerts, ...country.alerts];
  const replaced = new Set(all.flatMap((a) => a.references ?? []));
  const newest = new Set(withoutCopies(all));
  const holds = (a: WeatherAlert) => isOfficialWarning(a) && counts(a);
  const isLast = (a: WeatherAlert) => newest.has(a) && !replaced.has(a.id);

  const at = (a: WeatherAlert) => (a.geometry ? distanceToGeometryKm(a.geometry, place) : Infinity);
  const close = country.alerts.filter((a) => holds(a) && at(a) <= BESIDE_KM);
  const inside = new Set([...here, ...own.alerts].map((a) => a.id));
  const beside = close.filter((a) => isLast(a) && !hasEnded(a, now) && !inside.has(a.id) && !geometryContains(a.geometry, place));
  if (beside.length) return { is: "beside", alerts: [...new Map(beside.map((a) => [a.id, a])).values()].sort(byDanger) };

  // What had ended by the time of the answer was over then already.
  const updated = new Set(own.alerts.flatMap((a) => a.references ?? []));
  const had = own.alerts.filter((a) => holds(a) && !updated.has(a.id) && !(endOf(a) <= own.at));
  if (here.some(holds)) return { is: "unknown", own: false };
  if (!own.whole || now - own.at > LAST_MS) return { is: "unknown", own: false };
  if (had.length) {
    const over = had.filter((a) => isLast(a) && hasEnded(a, now)).sort(byDanger)[0];
    // The country's list may have been asked since: then "we couldn't check" isn't so.
    const asked = !!over && country.whole && country.at > endOf(over);
    return over && !asked && now - own.at >= NOW_MS ? { is: "ran", alert: over, until: endOf(over), at: own.at } : { is: "unknown", own: false };
  }
  const older = Math.min(own.at, country.at);
  // One beside the place that ended since may have a next one.
  if (!country.whole || now - country.at > LAST_MS || close.some((a) => !(endOf(a) <= country.at))) return { is: "unknown", own: true };
  return { is: now - older >= NOW_MS ? "was" : "none", at: older };
}
