/**
 * The view a map opens on when a warning covers the place: the warning area, the storm's arrows and the place, as
 * large as they fit in the part of the map nothing lies over, with room left beside them for the storms' labels.
 * Pure; components/map/layers/use-warning-frame applies it, once, and only to a map nobody has touched.
 */
import { geometryContains, latFromMercatorY, mercatorY, pointInPolygon, type BBox, type LatLon, type PolygonalGeometry } from "./geo";
import type { Insets } from "./map-labels";
import { stormArrow, type StormMark } from "./map-marks";

/** Today's opening view: a few hundred kilometres around the place. */
export const WIDE_ZOOM = 6;
/** Closer than this, a small warning would fill the screen without saying more. */
const MAX_ZOOM = 9.5;
/**
 * How much of the free map a warning may fill: nearly all of a small one, less and less of a large one, where the
 * weather around it says more than a closer look would.
 */
const fillWidth = (w: number) => Math.min(w, 240 + 0.3 * w);
const fillHeight = (h: number) => Math.min(h, 150 + 0.17 * h);
/** Kept free around the warning, and between it and a label. */
const MARGIN = 18;
const LABEL_GAP = 26;

export interface FrameInput {
  area: PolygonalGeometry | null | undefined;
  place: LatLon;
  marks?: readonly StormMark[];
  now: number;
  /** The map's size in pixels, and what lies over its edges. */
  width: number;
  height: number;
  padding?: Partial<Insets>;
  /** The widest label to leave room for; 0 for none. Left out: by the map's width. */
  labelWidth?: number;
}

export interface MapFrame {
  /** What the free part of the map shows: fit these inside the padding, with no margin of their own. */
  bounds: BBox;
  /** The same view as a camera: the middle of the free part, and the zoom. */
  center: LatLon;
  zoom: number;
}

/** A label's width on a map this wide: the short form on phones, the full one on wider maps. */
export const labelRoom = (width: number) => (width < 600 ? 100 : 190);

/** Mercator x and y as fractions of the world, y downwards. */
const toX = (lon: number) => (lon + 180) / 360;
const toY = (lat: number) => 0.5 - mercatorY(lat) / (2 * Math.PI);
const toLon = (x: number) => x * 360 - 180;
const toLat = (y: number) => latFromMercatorY((0.5 - y) * 2 * Math.PI);

/** The part of the area the place is in: a warning for several counties doesn't pull the view away to the others. */
function partAround(area: PolygonalGeometry, p: LatLon): number[][] {
  if (area.type === "Polygon") return area.coordinates[0] ?? [];
  return area.coordinates.find((poly) => pointInPolygon(p.lon, p.lat, poly))?.[0] ?? [];
}

/** The opening view for a warning, or null when it doesn't cover the place (or the map has no room to show it). */
export function warningFrame(i: FrameInput): MapFrame | null {
  if (!i.area || !geometryContains(i.area, i.place)) return null;
  const pad = { top: 0, right: 0, bottom: 0, left: 0, ...i.padding };
  const w = i.width - pad.left - pad.right - 2 * MARGIN;
  // On a phone held sideways, between the warning and the sheet, the margin would be most of what is free.
  const free = i.height - pad.top - pad.bottom;
  const h = Math.max(free - 2 * MARGIN, free * 0.8);
  if (w < 60 || h < 49) return null;

  const arrows = (i.marks ?? []).map((m) => stormArrow(m, i.now, { kmPerPx: 0, place: i.place }));
  const points: LatLon[] = [
    ...partAround(i.area, i.place).map(([lon, lat]) => ({ lat: lat!, lon: lon! })),
    i.place,
    ...arrows.flatMap((a) => [a.tail, a.dot, a.head]),
  ];
  const xs = points.map((p) => toX(p.lon));
  const ys = points.map((p) => toY(p.lat));
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  // Across the date line the numbers say nothing useful: leave the map as it is.
  if (x1 - x0 > 0.5) return null;

  // Labels need their width beside the warning, but never more than two fifths of the map.
  const room = arrows.length ? Math.min((i.labelWidth ?? labelRoom(i.width)) + LABEL_GAP, w * 0.4) : 0;
  const world = Math.min(Math.min(w - room, fillWidth(w)) / Math.max(x1 - x0, 1e-9), fillHeight(h) / Math.max(y1 - y0, 1e-9));
  const fit = Math.log2(world / 512);
  const zoom = Math.min(MAX_ZOOM, Math.max(WIDE_ZOOM, fit));
  const px = 512 * 2 ** zoom;

  let cx = (x0 + x1) / 2;
  let cy = (y0 + y1) / 2;
  if (fit < WIDE_ZOOM) {
    // Too big to show whole: the place in the middle, as the map opens without a warning.
    cx = toX(i.place.lon);
    cy = toY(i.place.lat);
  } else if (room) {
    const spare = w - (x1 - x0) * px;
    // Room on both sides: the warning in the middle. Else it moves aside, away from where the storms come from.
    if (spare / 2 < room) {
      const tails = arrows.reduce((s, a) => s + toX(a.tail.lon), 0) / arrows.length;
      cx += ((tails <= cx ? -1 : 1) * spare) / 2 / px;
    }
  }
  const halfW = (i.width - pad.left - pad.right) / 2 / px;
  const halfH = free / 2 / px;
  return {
    bounds: { west: toLon(cx - halfW), east: toLon(cx + halfW), north: toLat(cy - halfH), south: toLat(cy + halfH) },
    center: { lat: toLat(cy), lon: toLon(cx) },
    zoom,
  };
}

/** What identifies a warning across its updates: each update has a new id and names the ones before it. */
export function isSameWarning(a: { id: string; references?: readonly string[] }, seen: ReadonlySet<string>): boolean {
  return seen.has(a.id) || (a.references ?? []).some((r) => seen.has(r));
}
