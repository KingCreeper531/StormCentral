/**
 * Which rotation the radars' computers find leads the page as a rotating storm, and which is only a line in the storm
 * tracking. Told for every one, the page opened with one some 500 times a day over the country, and at 89 of 100 places
 * nothing came of it: a cell of 34 dBZ and 2,300 ft stood above a Flood Warning in Providence. The rule was made on 60
 * days of 2020 to 2025 and confirmed on 60 others (tools/rotation-headline/RESULT.md on the branch tornado-low-wind):
 * 81% fewer such headlines, and something comes true at 39 of 100 places instead of 11. Of 294 tornadoes with the lead
 * beforehand 42 lose it, and all of those keep the line, so the line has to stay in sight. Below it, no tornado's early
 * word was lost. Even one that leads had a tornado at 0.4 of 100 places: the words stay calm. Its numbers stand here
 * and nowhere else.
 */
import type { WeatherAlert } from "./api/types";
import type { StormCell } from "./feeds/storm-cells";
import { cellHeading, cellSeverity } from "./feeds/storm-parse";
import { destination, geometryContains, type LatLon } from "./geo";

/** The strongest echo (dBZ) from which a rotating cell is told as one at all, and from which it leads: with a tornado signature (TVS), or without one when it's this high too (thousands of feet). */
const TOLD_DBZ = 45;
const LEADS_TVS_DBZ = 50;
const LEADS_DBZ = 55;
const LEADS_TOP_KFT = 30;

/** Whether an official warning for a storm holds at a spot. */
export type StormWarned = (at: LatLon) => boolean;

const FOR_STORMS = /^(tornado|severe thunderstorm|extreme wind) warning/i;
/** From the warnings on the national map. */
export function stormWarned(alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">[], now: number): StormWarned {
  const areas = alerts.filter((a) => a.geometry && a.source !== "spotter" && FOR_STORMS.test(a.event) && Date.parse(a.ends ?? a.expires) > now);
  return (at) => areas.some((a) => geometryContains(a.geometry, at));
}

type Rotating = Pick<StormCell, "tvs" | "meso">;
/** Rank 5 of the radars' mesocyclones and more, or a TVS. */
export const isRotating = ({ tvs, meso }: Rotating) => cellSeverity({ tvs, meso, maxHailIn: null, severeHailProb: null }) >= 3;
/** Leads by itself. What isn't known doesn't count for it. */
const isStrong = (c: Rotating & Pick<StormCell, "maxDbz" | "topKft">) => (!!c.tvs && (c.maxDbz ?? 0) >= LEADS_TVS_DBZ) || ((c.maxDbz ?? 0) >= LEADS_DBZ && (c.topKft ?? 0) >= LEADS_TOP_KFT);

/** Its place in the page hangs on whether a warning holds at it. */
export const hangsOnWarning = (c: StormCell) => isRotating(c) && !isStrong(c);

/**
 * How a cell's rotation is told: "leads", as a "line" further down, or not at all (null, also without any). A warning
 * counts where the storm is now, not where the radar saw it. An echo that isn't known isn't called weak.
 */
export function rotationTold(c: StormCell, now: number, warned: StormWarned): "leads" | "line" | null {
  if (!isRotating(c)) return null;
  const km = c.motion ? (c.motion.speedKt * 1.852 * Math.max(0, now - Date.parse(c.time) || 0)) / 3_600_000 : 0;
  if (isStrong(c) || warned(c.motion ? destination(c, cellHeading(c.motion), km) : c)) return "leads";
  return c.maxDbz == null || c.maxDbz >= TOLD_DBZ ? "line" : null;
}
