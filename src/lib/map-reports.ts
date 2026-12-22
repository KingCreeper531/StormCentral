/**
 * Report marks on the map and in lists: which sign each kind carries, and which marks stand so close together that
 * they become one with a count. Official NWS reports are dark squares, spotter posts light circles, so shape says
 * who is speaking and the sign says what about. Pure.
 */
import type { Category } from "./community";
import type { StormReportKind } from "./feeds/storm-reports";
import { latFromMercatorY, mercatorY, type LatLon } from "./geo";
import type { GlyphId } from "./map-glyphs";

/** Only an official report of a tornado (landspout, waterspout) gets the tornado sign. */
export const REPORT_GLYPH: Record<StormReportKind, GlyphId> = {
  tornado: "tornado",
  funnel: "funnel",
  hail: "hail",
  wind: "wind",
  "wind-damage": "wind",
  flood: "flood",
  rain: "rain",
  snow: "snow",
  other: "other",
};

/** Spotter posts. "Tornado / funnel" is one choice there and nobody has confirmed it, so it's an eye: somebody is watching something. */
export const POST_GLYPH: Record<Category, GlyphId> = {
  observation: "note",
  rain: "rain",
  snow: "snow",
  hail: "hail",
  wind: "wind",
  tornado: "eye",
  flooding: "flood",
  lightning: "bolt",
  fog: "fog",
  sky: "camera",
};

/** From this zoom marks are tiles with signs; further out they're small coloured squares and dots, as many hundreds of them have to share the map. */
export const TILE_ZOOM = 7;
/** Tiles closer than this cover each other's signs. */
export const GROUP_PX = 17;

export interface MapReport {
  id: string;
  lat: number;
  lon: number;
  glyph: GlyphId;
  /** The higher is drawn on top, and stands for its group. */
  z: number;
}
export interface MapReportGroup<T extends MapReport> {
  /** The one on top. */
  top: T;
  /** Every report under the mark, the top one first. */
  ids: string[];
}

const worldPx = (r: LatLon, zoom: number) => {
  const world = 512 * 2 ** zoom;
  return { x: ((r.lon + 180) / 360) * world, y: (0.5 - mercatorY(Math.max(-85, Math.min(85, r.lat))) / (2 * Math.PI)) * world };
};
const fromWorldPx = (p: { x: number; y: number }, zoom: number): LatLon => {
  const world = 512 * 2 ** zoom;
  return { lon: (p.x / world) * 360 - 180, lat: latFromMercatorY((0.5 - p.y / world) * 2 * Math.PI) };
};

/**
 * Reports of the same kind that would cover each other at this zoom, as one mark each. Different kinds never share a
 * mark: "2" on a hail tile means two hail reports.
 */
export function groupReports<T extends MapReport>(reports: readonly T[], zoom: number, radius = GROUP_PX): MapReportGroup<T>[] {
  const groups: (MapReportGroup<T> & { x: number; y: number })[] = [];
  const cells = new Map<string, (typeof groups)[number][]>();
  for (const r of [...reports].sort((a, b) => b.z - a.z || (a.id < b.id ? -1 : 1))) {
    const { x, y } = worldPx(r, zoom);
    const cx = Math.floor(x / radius);
    const cy = Math.floor(y / radius);
    let home: (typeof groups)[number] | undefined;
    for (let i = -1; i <= 1 && !home; i++)
      for (let j = -1; j <= 1 && !home; j++) home = cells.get(`${r.glyph}|${cx + i}|${cy + j}`)?.find((g) => Math.hypot(g.x - x, g.y - y) < radius);
    if (home) {
      home.ids.push(r.id);
      continue;
    }
    const g = { top: r, ids: [r.id], x, y };
    groups.push(g);
    const key = `${r.glyph}|${cx}|${cy}`;
    const list = cells.get(key);
    if (list) list.push(g);
    else cells.set(key, [g]);
  }
  return groups.map(({ top, ids }) => ({ top, ids }));
}

/** What a tile must not hide or be hidden by: other tiles, and storm arrows. */
export interface Obstacles {
  points?: readonly LatLon[];
  lines?: readonly (readonly [LatLon, LatLon])[];
}
const POINT_GAP = 25;
const LINE_GAP = 19;
const MAX_SHIFT = 30;

/**
 * Where a tile is drawn: at its report, or a few pixels aside when it would lie under a storm's arrow or on another
 * tile (a funnel is reported right where the rotation is). Never more than about its own size, and none of it once
 * the map is zoomed in enough for both.
 */
export function standAside(at: LatLon, zoom: number, o: Obstacles): LatLon {
  const from = worldPx(at, zoom);
  const p = { ...from };
  const segments = [
    ...(o.points ?? []).map((q) => ({ a: worldPx(q, zoom), b: worldPx(q, zoom), gap: POINT_GAP })),
    ...(o.lines ?? []).map(([a, b]) => ({ a: worldPx(a, zoom), b: worldPx(b, zoom), gap: LINE_GAP })),
  ].filter((s) => Math.min(s.a.x, s.b.x) - from.x < 60 && from.x - Math.max(s.a.x, s.b.x) < 60 && Math.min(s.a.y, s.b.y) - from.y < 60 && from.y - Math.max(s.a.y, s.b.y) < 60);
  // Out of one can be into the next: a few rounds settle it.
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const { a, b, gap } of segments) {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const len2 = dx * dx + dy * dy;
      const k = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
      const [vx, vy] = [p.x - (a.x + k * dx), p.y - (a.y + k * dy)];
      const d = Math.hypot(vx, vy);
      if (d >= gap - 0.5) continue;
      // Right on it: below a line, below and to the right of a point.
      const len = Math.sqrt(len2);
      const side = dx >= 0 ? 1 : -1;
      const [ux, uy] = d > 0.5 ? [vx / d, vy / d] : len ? [(-dy / len) * side, (dx / len) * side] : [Math.SQRT1_2, Math.SQRT1_2];
      p.x += ux * (gap - d);
      p.y += uy * (gap - d);
      moved = true;
    }
    if (!moved) break;
  }
  const shift = Math.hypot(p.x - from.x, p.y - from.y);
  if (shift === 0) return at;
  const k = Math.min(1, MAX_SHIFT / shift);
  return fromWorldPx({ x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k }, zoom);
}

/** The groups only change with the zoom, and in steps: the same answer for every zoom in between. */
export const groupZoom = (zoom: number) => Math.floor(zoom * 2) / 2;

/** What a tap on a mark opens: its top report, then the next one under it with each further tap. */
export function nextInGroup(ids: readonly string[], current: string | null): string | null {
  const i = current ? ids.indexOf(current) : -1;
  return ids[(i + 1) % ids.length] ?? null;
}

/** The count on a mark: none for one, "9+" when it won't fit. */
export const groupCount = (n: number) => (n < 2 ? "" : n > 9 ? "9+" : String(n));
