/**
 * The storm in the leading warning and the next town it comes near, with the
 * time: our own estimate, always marked as one on air. From the storm cell
 * the radar tracks inside the warning, the same sums as the app's storm
 * tracking (lib/storm-eta), or else from the warning's own motion line.
 */
import type { StormMotion, WeatherAlert } from "../api/types";
import type { StormCell } from "../feeds/storm-cells";
import { bearingDeg, distanceToGeometryKm, geometryContains, type LatLon } from "../geo";
import { incomingStorms } from "../storm-eta";
import { isSoon } from "../path-words";
import { stormNow, townsInPath, type PathPlace } from "../storm-path";
import { PATH_EVENTS } from "../storm-path-rules";
import { samePlace } from "./marks";

export interface AirEstimate {
  /** The storm where the radar last saw it: that's where the rain on screen is. */
  from: LatLon;
  /** The radar's storm cell it comes from, if it's one. */
  cell?: string;
  /** The town it comes near. */
  to: LatLon;
  name: string;
  /** When, epoch ms. */
  at: number;
  /** It can be there any minute: anywhere the warning covers, and from its own motion line also where the storm is near (lib/path-words `isSoon`). */
  soon: boolean;
}

/** A cell this far outside the warning can still be its storm: the outline is drawn ahead of it. */
const CELL_KM = 12;
/** They are the warning's own storm: told as the radar has it. */
const OWN = { inside: () => true, clear: () => false };
/**
 * The arrow runs straight from the storm to the town, so it has to look like the storm's way: a town the storm only
 * brushes would turn it aside. Counted on 242 warnings of 2022 to 2025 with their own motion lines: without this 24 of 76
 * arrows were more than 45° off, one 77°; with it 74 still have one.
 */
const OFF_WAY_DEG = 30;
const onWay = (from: LatLon, to: LatLon, headingDeg: number) => Math.abs(((bearingDeg(from, to) - headingDeg + 540) % 360) - 180) <= OFF_WAY_DEG;
/** Sooner than this it's there already, and a time says nothing. */
const MIN_MINUTES = 2;

/** Over an hour that's still to come there's no arrow: it starts where the storm is now, and "any minute" is said of now. */
export const arrowOver = (frame: { forecast?: boolean } | undefined): boolean => !frame?.forecast;

export interface EstimateInput {
  lead: Pick<WeatherAlert, "event" | "geometry" | "ends" | "expires">;
  /** The warning's own motion line, for a storm the radar has no cell for. */
  motion: StormMotion | null;
  cells: readonly StormCell[];
  /** The place on air, by its short name; it comes first when the storm is heading there. */
  place: (LatLon & { name: string }) | null;
  /** The towns on the map. */
  towns: readonly PathPlace[];
  now: number;
}

export function airEstimate({ lead, motion, cells, place, towns, now }: EstimateInput): AirEstimate | null {
  const area = lead.geometry;
  if (!area || !PATH_EVENTS.has(lead.event)) return null;
  const until = Date.parse(lead.ends ?? lead.expires);
  const ahead = (at: number) => at - now >= MIN_MINUTES * 60_000 && at <= until;
  const soon = (p: LatLon, at: number) => isSoon(geometryContains(area, p), (at - now) / 60_000);
  // The place itself, then the warning's towns, larger ones first.
  // The map has the place on air too, its dot a little beside ours: told of both, the way ahead keeps only one of them.
  const inside = towns.filter((p) => geometryContains(area, p) && !samePlace(p, place)).sort((a, b) => a.size - b.size);
  const targets: PathPlace[] = [...(place ? [{ ...place, size: -1 }] : []), ...inside];

  const own = cells.filter((c) => c.motion && (geometryContains(area, c) || distanceToGeometryKm(area, c) <= CELL_KM));
  if (own.length) {
    const found = targets.flatMap((p) => {
      const s = incomingStorms(own, p, now, OWN, 1)[0];
      return s && ahead(s.arrivesAt) && onWay(s, p, s.headingDeg) ? [{ p, s }] : [];
    });
    // The place on air, else the town reached first.
    const best = found.find((f) => f.p.size === -1) ?? found.sort((a, b) => a.p.size - b.p.size || a.s.arrivesAt - b.s.arrivesAt)[0];
    if (best) {
      return { from: { lat: best.s.lat, lon: best.s.lon }, cell: best.s.id, to: { lat: best.p.lat, lon: best.p.lon }, name: best.p.name, at: best.s.arrivesAt, soon: geometryContains(area, best.p) };
    }
  }
  if (!motion) return null;
  // A line of storms has several reference points: the arrow starts at the one nearest the town.
  const starts = stormNow(motion, now);
  const startFor = (town: LatLon) => [...starts].sort((a, b) => (a.lat - town.lat) ** 2 + (a.lon - town.lon) ** 2 - (b.lat - town.lat) ** 2 - (b.lon - town.lon) ** 2)[0]!;
  const path = townsInPath(motion, targets, now, until).filter((p) => ahead(p.at) && onWay(startFor(p), p, motion.headingDeg));
  const town = path.find((p) => p.size === -1) ?? path[0];
  if (!town) return null;
  const from = startFor(town);
  return { from, to: { lat: town.lat, lon: town.lon }, name: town.name, at: town.at, soon: soon(town, town.at) };
}
