/** The order of the list of storm cells. Pure; components/radar/storm-detail shows it. */
import type { StormCell } from "./feeds/storm-cells";
import { cellEta, cellSeverity, type CellLevel } from "./feeds/cell-track";
import { cellDanger } from "./feeds/hail-unseen";
import { haversineKm, type LatLon } from "./geo";

export type StormOrder = "nearest" | "strongest";

export interface ListedCell {
  c: StormCell;
  level: CellLevel;
  /** Minutes until it gets to the place, for one on its way there. */
  eta: number | null;
  km: number;
}

/** Rotation the radar detected this near (60 miles) comes before everything else, wherever it's heading. */
const ROTATION_NEAR_KM = 96.6;
/** How many the list shows. */
const SHOWN = 12;

/**
 * The storms worth a line: severe ones, and any that's on its way to the place.
 * - `nearest`: detected rotation within 60 miles, then those on their way, the soonest first, then the rest by distance.
 * - `strongest`: for a look at the whole country. Those on their way, then by strength.
 * Every detected rotation is in it, however far down: what the map marks with a triangle can be reached here with the
 * keyboard and a screen reader.
 */
export function listedCells(cells: readonly StormCell[], at: LatLon, now: number, order: StormOrder): ListedCell[] {
  const near = (x: ListedCell) => Number(!!x.c.tvs && x.km <= ROTATION_NEAR_KM);
  const coming = (a: ListedCell, b: ListedCell) => Number(b.eta != null) - Number(a.eta != null) || (a.eta ?? 0) - (b.eta ?? 0);
  return cells
    .map((c) => ({ c, level: cellSeverity(c), eta: cellEta(c, at, { now }), km: haversineKm(at, c) }))
    .filter((x) => cellDanger(x.c) >= 2 || x.eta != null)
    .sort((a, b) =>
      order === "nearest" ? near(b) - near(a) || (near(a) ? a.km - b.km : coming(a, b) || a.km - b.km) : Number(b.eta != null) - Number(a.eta != null) || cellDanger(b.c) - cellDanger(a.c) || (a.eta ?? 0) - (b.eta ?? 0),
    )
    .filter((x, i) => i < SHOWN || x.c.tvs);
}
