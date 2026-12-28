/** The order of the list of storm cells. Pure; components/radar/storm-detail shows it. */
import type { StormCell } from "./feeds/storm-cells";
import type { CellLevel } from "./feeds/cell-track";
import { cellEta, cellSeverity } from "./feeds/cell-path";
import { cellDanger } from "./feeds/hail-unseen";
import { haversineKm, type LatLon } from "./geo";
import { oneEach } from "./one-each";

export type StormOrder = "nearest" | "strongest";

export interface ListedCell {
  c: StormCell;
  /** The most any radar that lists this storm sees in it. */
  level: CellLevel;
  tvs: StormCell["tvs"];
  /** What the other radars call it. */
  also: string[];
  /** Minutes until it gets to the place, for one on its way there. */
  eta: number | null;
  km: number;
}

/** Rotation the radar detected this near (60 miles) comes before everything else, wherever it's heading. */
export const NEAR_LIST_KM = 96.6;
/** How many the list shows. */
const SHOWN = 12;

/**
 * The storms worth a line: severe ones, and any that's on its way to the place.
 * - `nearest`: detected rotation within 60 miles, then those on their way, the soonest first, then the rest by distance.
 * - `strongest`: for a look at the whole country. Those on their way, then by strength.
 * Every detected rotation is in it, however far down: what the map marks with a triangle can be reached here with the
 * keyboard and a screen reader. A storm that several radars list has one line (lib/one-each), but for a detected rotation
 * that the card of the one shown wouldn't lead to.
 */
export function listedCells(cells: readonly StormCell[], at: LatLon, now: number, order: StormOrder): ListedCell[] {
  const near = (x: ListedCell) => Number(!!x.tvs && x.km <= NEAR_LIST_KM);
  const coming = (a: ListedCell, b: ListedCell) => Number(b.eta != null) - Number(a.eta != null) || (a.eta ?? 0) - (b.eta ?? 0);
  const all = cells.map((c): ListedCell => ({ c, level: cellSeverity(c), tvs: c.tvs, also: [], eta: cellEta(c, at, { now }), km: haversineKm(at, c) })).filter((x) => cellDanger(x.c) >= 2 || x.eta != null);
  const of = new Map(all.map((x) => [x.c, x]));
  return oneEach(all.map((x) => x.c), now)
    .flatMap((group) => {
      // The soonest to come stands for the storm, as in the storm tracking; else the worst.
      const [one, ...others] = group.map((c) => of.get(c)!).sort((a, b) => (a.eta ?? Infinity) - (b.eta ?? Infinity) || Number(!!b.tvs) - Number(!!a.tvs) || cellDanger(b.c) - cellDanger(a.c) || a.km - b.km);
      if (!others.length) return [one!];
      const apart = others.filter((x) => x.tvs && !one!.tvs);
      const same = others.filter((x) => !apart.includes(x));
      return [{ ...one!, level: Math.max(one!.level, ...same.map((x) => x.level)) as CellLevel, also: same.map((x) => x.c.id) }, ...apart];
    })
    .sort((a, b) =>
      order === "nearest" ? near(b) - near(a) || (near(a) ? a.km - b.km : coming(a, b) || a.km - b.km) : Number(b.eta != null) - Number(a.eta != null) || cellDanger(b.c) - cellDanger(a.c) || (a.eta ?? 0) - (b.eta ?? 0),
    )
    .filter((x, i) => i < SHOWN || x.tvs);
}
