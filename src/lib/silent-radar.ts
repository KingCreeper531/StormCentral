/**
 * Storms whose radar has stopped sending. Its list then has them as they were at its last scan, and 20 minutes later
 * nobody says where they are (`CELL_OLD_MS`): but gone from sight isn't gone. The page would have turned calm with the
 * storm overhead, or minutes before it was due. Only a newer scan takes them away, of that radar or of another one that
 * sees the place. The feed keeps a scan for 45 minutes (storm-parse), so this ends then.
 */
import { cellEta } from "./feeds/cell-path";
import { CELL_OLD_MS } from "./feeds/cell-track";
import { HAIL_RANGE_KM } from "./feeds/hail-unseen";
import type { StormCell } from "./feeds/storm-cells";
import { haversineKm, type LatLon } from "./geo";
import { radarSite } from "./radar/site-utils";
import { CORRIDOR_KM, isNotableCell, OVER_KM, PASS_KM, type StormEtaResponse } from "./storm-eta";

const MIN = 60_000;
/** A storm that was due longer ago than this has most likely gone by. The same as for one that has left the tracking (lib/opening STAYS_MS). */
const STAYS_MS = 30 * MIN;

/** When each radar last saw anything, once for each list: everybody's place is asked about with the same one. */
const known = new WeakMap<readonly StormCell[], Map<string, number>>();
function newestOf(cells: readonly StormCell[]): Map<string, number> {
  let newest = known.get(cells);
  if (!newest) {
    known.set(cells, (newest = new Map()));
    for (const c of cells) newest.set(c.radar, Math.max(newest.get(c.radar) ?? 0, Date.parse(c.time)));
  }
  return newest;
}

export function lostStorm(cells: readonly StormCell[], p: LatLon, now: number): StormEtaResponse["lost"] {
  const newest = newestOf(cells);
  /** Whether a radar looks at the place now: it would list the storm if it were still there. */
  const seen = (after: number) =>
    [...newest].some(([radar, at]) => {
      if (at <= after || now - at > CELL_OLD_MS) return false;
      const site = radarSite(radar);
      return !!site && haversineKm(site, p) <= HAIL_RANGE_KM;
    });
  let lost: StormEtaResponse["lost"];
  for (const c of cells) {
    const at = Date.parse(c.time);
    if (now - at <= CELL_OLD_MS || !isNotableCell(c) || newest.get(c.radar)! > at) continue;
    const km = haversineKm(c, p);
    const eta = cellEta(c, p, { now: at, corridorKm: CORRIDOR_KM });
    const due = eta == null ? null : at + eta * MIN;
    const over = km <= OVER_KM;
    const comes = due != null && now - due <= STAYS_MS;
    if (!(over || comes || km <= PASS_KM) || seen(at)) continue;
    lost ??= {};
    if (over) lost.over = Math.max(lost.over ?? 0, at);
    else if (comes) lost.due = Math.min(lost.due ?? Infinity, due);
  }
  return lost;
}
