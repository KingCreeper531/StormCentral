/** What a radar storm cell means: how serious it is, where it goes and when it gets somewhere. Apart from how the lists are read (storm-parse): every page needs this, and none of that. */
import { destination, type LatLon } from "../geo";
import { stormEta } from "../science/storm-motion";
import type { StormCell } from "./storm-cells";
import { trueNow } from "./true-time";

/** Mesocyclone detection strength rank at which a circulation counts as a mesocyclone. */
export const MESO_RANK = 5;

/**
 * 4 tornado vortex signature · 3 mesocyclone · 2 severe hail (≥ 1" or POSH ≥ 50%)
 * · 1 worth watching (POSH ≥ 30% or a weak circulation) · 0 ordinary cell.
 * Levels ≥ 1 stay visible when the map is zoomed out.
 */
export type CellLevel = 0 | 1 | 2 | 3 | 4;

export function cellSeverity(c: Pick<StormCell, "tvs" | "meso" | "maxHailIn" | "severeHailProb">): CellLevel {
  if (c.tvs) return 4;
  if (c.meso != null && c.meso >= MESO_RANK) return 3;
  if ((c.maxHailIn ?? 0) >= 1 || (c.severeHailProb ?? 0) >= 50) return 2;
  if ((c.severeHailProb ?? 0) >= 30 || (c.meso ?? 0) > 0) return 1;
  return 0;
}

/** Forecast minutes after the scan, as the radar's own storm tracking reports them. */
export const TRACK_MINUTES = [15, 30, 45, 60] as const;

/** Heading the cell moves toward: the FROM direction + 180° (see `motionOf`). */
export const cellHeading = (m: NonNullable<StormCell["motion"]>) => (m.fromDeg + 180) % 360;

/**
 * Forecast positions from the scan position and motion, measured from the
 * scan time. Empty for cells without usable motion (under 1 kt).
 */
export function cellTrack(
  c: Pick<StormCell, "lat" | "lon" | "motion">,
  minutes: readonly number[] = TRACK_MINUTES,
): { minutes: number; lat: number; lon: number }[] {
  if (!c.motion || c.motion.speedKt < 1) return [];
  const kmPerMin = (c.motion.speedKt * 1.852) / 60;
  const heading = cellHeading(c.motion);
  return minutes.map((m) => ({ minutes: m, ...destination({ lat: c.lat, lon: c.lon }, heading, kmPerMin * m) }));
}

/** A scan older than this says nothing any more of where its storm is: it turned, grew or died since. (use-opening's TRACK_MS is the same for a whole answer.) */
export const CELL_OLD_MS = 20 * 60_000;

/**
 * Minutes until the cell reaches `p`, extrapolated from its scan to `now`;
 * null when it's moving away, was last seen over 20 minutes ago, will pass more
 * than `corridorKm` to either side, or is further out than `horizonMin` (cell tracking is only forecast
 * an hour ahead).
 */
export function cellEta(
  c: Pick<StormCell, "lat" | "lon" | "time" | "motion">,
  p: LatLon,
  { now = trueNow(), corridorKm = 10, horizonMin = 60 }: { now?: number; corridorKm?: number; horizonMin?: number } = {},
): number | null {
  if (!c.motion || c.motion.speedKt < 1 || now - Date.parse(c.time) > CELL_OLD_MS) return null;
  const eta = stormEta(
    { headingDeg: cellHeading(c.motion), speedKt: c.motion.speedKt, positions: [[c.lon, c.lat]], time: c.time },
    p,
    corridorKm,
    now,
  );
  return eta != null && eta <= horizonMin ? eta : null;
}

// ─── Report presentation (pure) ─────────────────────────────────────────────
