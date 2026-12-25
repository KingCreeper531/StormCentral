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
import { warnedByCanada } from "./canada";
import type { StormCell } from "./feeds/storm-cells";
import { cellHeading, cellSeverity } from "./feeds/storm-parse";
import { destination, distanceToGeometryKm, geometryContains, type LatLon } from "./geo";

/** The strongest echo (dBZ) from which a rotating cell is told as one at all, and from which it leads: with a tornado signature (TVS), or without one when it's this high too (thousands of feet). */
const TOLD_DBZ = 45;
const LEADS_TVS_DBZ = 50;
const LEADS_DBZ = 55;
const LEADS_TOP_KFT = 30;

/** The official warnings for storms, asked at a spot. */
export interface StormWarned {
  /** One holds there. */
  inside: (at: LatLon) => boolean;
  /** It's known that none does, nor right beside it: only then may a rotating storm be spoken of calmly. */
  clear: (at: LatLon) => boolean;
  /** The list for there should be here and isn't: a warning may hold all the same. */
  late?: (at: LatLon) => boolean;
}
/** The list's place for a storm is some kilometers ahead of its strongest rain, and the outline is drawn by hand: this near a warning, the storm is probably its own. */
const BESIDE_KM = 10;

const FOR_STORMS = /^(tornado|severe thunderstorm|extreme wind) warning/i;
/** From the warnings on the national map. `known`: the list is here and recent; an old one can still say that a warning holds, but not that none does. `late`: it should be here and isn't. */
export function stormWarned(alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">[], now: number, known: boolean, late = !known): StormWarned {
  const areas = alerts.filter((a) => a.geometry && a.source !== "spotter" && FOR_STORMS.test(a.event) && Date.parse(a.ends ?? a.expires) > now);
  return { inside: (at) => areas.some((a) => geometryContains(a.geometry, at)), clear: (at) => known && !areas.some((a) => distanceToGeometryKm(a.geometry!, at) <= BESIDE_KM), late: () => late };
}
/** With Canada's list beside the US one, on the pages that load them apart. South of all of Canada only the US one counts. */
export function withCanada(us: StormWarned, canada: StormWarned): StormWarned {
  const there = (at: LatLon) => warnedByCanada(at, null);
  return { inside: (at) => us.inside(at) || canada.inside(at), clear: (at) => us.clear(at) && (canada.clear(at) || !there(at)), late: (at) => !!us.late?.(at) || (there(at) && !!canada.late?.(at)) };
}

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
