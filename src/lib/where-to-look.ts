/**
 * Where a storm stands in the sky, for its card: "southwest, its top about two fists above the horizon". Without a
 * compass or a camera: a phone's compass is too often wrong for more. One fist at arm's length is about 10 degrees.
 *
 * Counted on 5 storm days (3,653 pairs of scans, 10 minutes apart): the angle is within 10 degrees 9 times in 10 at 10
 * to 15 miles, within 5 at 20 to 30 and within 2 at 45 to 60. The list has the top of the strong echo, and the cloud
 * reaches higher: so "or higher".
 */
import type { NearAlert } from "./near-alerts";
import { sunPosition } from "./astro/sun";
import { CELL_OLD_MS } from "./feeds/cell-track";
import { cellSeverity } from "./feeds/cell-path";
import type { StormCell } from "./feeds/storm-cells";
import { bearingDeg, compassWord, haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { placeInSentence } from "./opening";
import { isRotating, placeNow } from "./rotation-told";
import { EDGE_KM } from "./storm-course";
import { slabLevel } from "./warning-advice";

/** 10 miles: lightning strikes this far from a storm, and nobody should stand at a window for it. */
const NEAR_KM = 16.1;
const FAR_KM = 96.6;
/** Farther than this from its radar a rotation is hardly ever found, so none in the list says nothing (radar/storm-detail). The counted angles end there, too. */
const RADAR_SEES_KM = 230;
const SOON_MS = 10 * 60_000;
/** The Earth's radius, a seventh larger for the way light bends in the air. */
const BENT_EARTH_KM = (6371 * 7) / 6;

/** How high a top stands over a flat horizon, degrees. */
export const degreesUp = (topKm: number, km: number) => (Math.atan2(topKm - km ** 2 / (2 * BENT_EARTH_KM), km) * 180) / Math.PI;

/** Rain without a storm in it, mostly. */
const isStorm = (c: StormCell) => (c.maxDbz ?? 99) >= 40 || cellSeverity(c) > 0;

/**
 * The line, or null: at night, too near or too far, and never where it could call somebody to a window who should be
 * away from it: for a storm the radar sees spinning, under a warning to act on or right beside one, with any storm within 10 miles or there within 10
 * minutes, or while the warnings aren't known.
 */
export function whereToLook(c: StormCell, q: { cells: readonly StormCell[]; near: readonly Pick<NearAlert, "alert" | "distanceKm">[]; known: boolean; place: LatLon & { name: string }; now: number }, t: Translator): string | null {
  const { cells, near, known, place, now } = q;
  if (!known || isRotating(c) || (c.rangeKm ?? 0) > RADAR_SEES_KM || c.topKft == null || c.topKft <= 0 || now - Date.parse(c.time) > CELL_OLD_MS) return null;
  const at = placeNow(c, now);
  const km = haversineKm(place, at);
  if (km > FAR_KM || sunPosition(new Date(now), place.lat, place.lon).altitude < 0) return null;
  if (near.some((x) => x.distanceKm <= EDGE_KM && slabLevel(x.alert))) return null;
  // Its place at the scan too: a wrong motion must not carry it away. An old scan counts as well.
  if ([c, ...cells.filter(isStorm)].some((x) => [x, placeNow(x, now), placeNow(x, now + SOON_MS)].some((p) => haversineKm(p, place) < NEAR_KM))) return null;
  const fists = Math.round(degreesUp(c.topKft * 0.3048, km) / 10);
  const name = placeInSentence(place.name);
  const vars = { place: name ?? "", direction: t(compassWord(bearingDeg(place, at))) };
  const where = name ? t("From a window in {place}, look {direction}.", vars) : t("From a window at your place, look {direction}.", vars);
  const high = fists < 1 ? t("The storm stands low above the horizon.") : t.plural(fists, "Its top is about one fist above the horizon, or higher (your fist at arm's length).", "Its top is about {n} fists above the horizon, or higher (your fist at arm's length).");
  return `${where} ${high} ${t("Clouds, trees or rain may hide it.")}`;
}
