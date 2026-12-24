/**
 * Which rotation the radars' computers find is told as a rotating storm. Told for every one, the page opened with one
 * some 580 times a day over the country, and at 88 of 100 places nothing came of it: a cell of 34 dBZ and 2,300 ft
 * stood above a Flood Warning in Providence. Counted on 120 days of 2020 to 2025 (tools/rotation-headline/RESULT.md on
 * the branch tornado-low-wind): under 45 dBZ and without a warning at the storm something came true at 1 to 3.5 of 100
 * places, and no tornado's early word was lost by leaving those out. The numbers of that rule stand here and nowhere else.
 */
import type { WeatherAlert } from "./api/types";
import type { StormCell } from "./feeds/storm-cells";
import { cellHeading, cellSeverity } from "./feeds/storm-parse";
import { destination, geometryContains, type LatLon } from "./geo";

/** A rotating cell with a weaker echo (dBZ) is told as rotating only inside an official warning for a storm. */
export const TOLD_DBZ = 45;

/** Whether an official warning for a storm holds at a spot. */
export type StormWarned = (at: LatLon) => boolean;

const FOR_STORMS = /^(tornado|severe thunderstorm|extreme wind) warning/i;
/** From the warnings on the national map. */
export function stormWarned(alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">[], now: number): StormWarned {
  const areas = alerts.filter((a) => a.geometry && a.source !== "spotter" && FOR_STORMS.test(a.event) && Date.parse(a.ends ?? a.expires) > now);
  return (at) => areas.some((a) => geometryContains(a.geometry, at));
}

/** Rotation too weak to be told by itself. An echo that isn't known isn't called weak. */
export const isWeakRotation = (c: Pick<StormCell, "tvs" | "meso" | "maxDbz">) => cellSeverity({ ...c, maxHailIn: null, severeHailProb: null }) >= 3 && c.maxDbz != null && c.maxDbz < TOLD_DBZ;

/** The cell as it's told on its way to a place: without its rotation when that is too weak and no warning holds where the storm is now. Its hail still counts. */
export function asTold(c: StormCell, now: number, warned: StormWarned): StormCell {
  if (!isWeakRotation(c)) return c;
  const km = c.motion ? (c.motion.speedKt * 1.852 * Math.max(0, now - Date.parse(c.time) || 0)) / 3_600_000 : 0;
  return warned(c.motion ? destination(c, cellHeading(c.motion), km) : c) ? c : { ...c, tvs: null, meso: null };
}
