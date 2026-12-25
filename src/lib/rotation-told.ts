/** Which rotation Radar tells about. Whether a storm is warned is in ./rotation-rule. */
import type { StormCell } from "./feeds/storm-cells";
import { cellHeading, cellSeverity } from "./feeds/cell-path";
import { destination, type LatLon } from "./geo";
import type { StormWarned } from "./rotation-rule";

/** The strongest echo (dBZ) from which a rotating cell is told as one at all, and from which it leads: with a tornado signature (TVS), or without one when it's this high too (thousands of feet). */
const TOLD_DBZ = 45;
const LEADS_TVS_DBZ = 50;
const LEADS_DBZ = 55;
const LEADS_TOP_KFT = 30;

type Rotating = Pick<StormCell, "tvs" | "meso">;
/** Rank 5 of the radars' mesocyclones and more, or a TVS. */
export const isRotating = ({ tvs, meso }: Rotating) => cellSeverity({ tvs, meso, maxHailIn: null, severeHailProb: null }) >= 3;
/** Leads by itself. What isn't known doesn't count for it. */
const isStrong = (c: Rotating & Pick<StormCell, "maxDbz" | "topKft">) => (!!c.tvs && (c.maxDbz ?? 0) >= LEADS_TVS_DBZ) || ((c.maxDbz ?? 0) >= LEADS_DBZ && (c.topKft ?? 0) >= LEADS_TOP_KFT);

/** Where the cell is now: moved on from where the radar saw it. */
export const placeNow = (c: StormCell, now: number): LatLon => (c.motion ? destination(c, cellHeading(c.motion), (c.motion.speedKt * 1.852 * Math.max(0, now - Date.parse(c.time) || 0)) / 3_600_000) : c);
/** See `StormWarned.clear`, for the cell where it is now. */
export const isClear = (c: StormCell, now: number, warned: StormWarned) => warned.clear(placeNow(c, now));

/**
 * How a cell's rotation is told: "leads", as a "line" further down, or not at all (null, also without any). A warning
 * counts where the storm is now, not where the radar saw it. An echo that isn't known isn't called weak, and while the
 * warnings are late a weak one has its line too: it may be inside one.
 */
export function rotationTold(c: StormCell, now: number, warned: StormWarned): "leads" | "line" | null {
  if (!isRotating(c)) return null;
  const at = placeNow(c, now);
  if (isStrong(c) || warned.inside(at)) return "leads";
  return warned.late?.(at) || c.maxDbz == null || c.maxDbz >= TOLD_DBZ ? "line" : null;
}
