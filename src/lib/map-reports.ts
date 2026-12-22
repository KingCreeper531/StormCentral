/**
 * Report marks on the map and in lists: which sign each kind carries, and which marks stand so close together that
 * they become one with a count. Official NWS reports are dark squares, spotter posts light circles, so shape says
 * who is speaking and the sign says what about. Pure.
 */
import type { Category } from "./community";
import type { StormReportKind } from "./feeds/storm-reports";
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

const worldPx = (r: MapReport, zoom: number) => {
  const world = 512 * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, r.lat)) * Math.PI) / 180);
  return { x: ((r.lon + 180) / 360) * world, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world };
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

/** The groups only change with the zoom, and in steps: the same answer for every zoom in between. */
export const groupZoom = (zoom: number) => Math.floor(zoom * 2) / 2;

/** What a tap on a mark opens: its top report, then the next one under it with each further tap. */
export function nextInGroup(ids: readonly string[], current: string | null): string | null {
  const i = current ? ids.indexOf(current) : -1;
  return ids[(i + 1) % ids.length] ?? null;
}

/** The count on a mark: none for one, "9+" when it won't fit. */
export const groupCount = (n: number) => (n < 2 ? "" : n > 9 ? "9+" : String(n));
