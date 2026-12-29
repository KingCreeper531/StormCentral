/**
 * The radar map's first moment. The map itself takes seconds until it has drawn anything: its worker has to start, take
 * the land and every warning of the country apart and build them up for the graphics card. What people look for first
 * is there long before: the newest scan and the warnings. So a plain picture of the same view stands in until the map has
 * drawn the same: land and borders (under the map, which stays clear until it has its own), the newest scan and the
 * outlines of the warnings (over it), from the very tiles, data and layers the map uses (nothing is loaded twice). components/map/opening-picture draws it; this is the pure part.
 */
import { mapTileZoom } from "../radar/nowcast-view";
import { tileUrl, wmsTileUrl } from "../radar/nowcast-tiles";
import type { RadarFrame } from "../radar/frames";
import { layerGroup, type BaseLayer, type LayerGroup } from "./style";

/** A flat map's view, north up: `scale` px are the whole world, whose top left corner lies at `x`, `y` on the map. */
export interface FlatView {
  zoom: number;
  scale: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Tile {
  z: number;
  /** As it's asked for, and where it lies: past the date line that's another world to the side. */
  x: number;
  y: number;
  left: number;
  top: number;
  size: number;
}

/** The tiles of zoom `z` that lie on the view. */
export function tilesOn(v: FlatView, z: number): Tile[] {
  const n = 2 ** z;
  const size = v.scale / n;
  const out: Tile[] = [];
  const [x0, x1] = [Math.floor(-v.x / size), Math.ceil((v.width - v.x) / size) - 1];
  const [y0, y1] = [Math.max(0, Math.floor(-v.y / size)), Math.min(n - 1, Math.ceil((v.height - v.y) / size) - 1)];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ z, x: ((x % n) + n) % n, y, left: v.x + x * size, top: v.y + y * size, size });
  return out;
}

/** The zoom of the land's tiles the map shows at `zoom` (vector tiles of 512 px). */
export const landZoom = (zoom: number, maxzoom = 15) => Math.min(maxzoom, Math.max(0, Math.floor(zoom)));

/** A scan's tiles on the view, at the addresses the map asks for. Null for a scan that isn't made of tiles. */
export function scanTiles(f: RadarFrame, v: FlatView): (Tile & { url: string })[] | null {
  if (f.image || f.sweep) return null;
  const z = Math.min(f.maxzoom, mapTileZoom(v.zoom) + (f.tileSize === 512 ? 0 : 1));
  if (z < (f.minzoom ?? 0)) return [];
  const wms = f.tileUrl.includes("{bbox-epsg-3857}");
  return tilesOn(v, z)
    .filter((t) => !f.bounds || touches(t, f.bounds))
    .map((t) => ({ ...t, url: wms ? wmsTileUrl(f.tileUrl, t) : tileUrl(f.tileUrl, t) }));
}

/** Whether a tile lies on a box [w, s, e, n], counted in tiles as MapLibre does. */
function touches(t: Tile, [w, s, e, n]: readonly [number, number, number, number]): boolean {
  const count = 2 ** t.z;
  const col = (lon: number) => ((lon + 180) / 360) * count;
  const row = (lat: number) => ((1 - Math.asinh(Math.tan((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180)) / Math.PI) / 2) * count;
  return t.x >= Math.floor(col(w)) && t.x < Math.ceil(col(e)) && t.y >= Math.floor(row(n)) && t.y < Math.ceil(row(s));
}

const IN_PICTURE: ReadonlySet<LayerGroup | null> = new Set<LayerGroup | null>(["water", "waterways", "countries", "states", "counties"]);
/** The basemap's layers in the picture: water and borders. Roads, parks and names come with the map. */
export const pictureLayers = (layers: readonly BaseLayer[]) => layers.filter((l) => (l.type === "fill" || l.type === "line") && IN_PICTURE.has(layerGroup(l)));

/** The map's own radar tiles fade in this softly (components/map/layers/radar-layer), and so does the picture. */
export const TILE_FADE_MS = 220;
/** The picture's scan stays until the map has painted its own whole: what came in last is still fading in there. */
export const SETTLE_MS = TILE_FADE_MS + 20;
/**
 * The map gets this long for a thing, from when it has its style. Then whatever is there shows. The land lies under the
 * map's own and hides nothing: it stays until that is drawn. So do warnings the map hasn't (components/map/opening-picture).
 */
export const LONGEST_MS = { land: Infinity, scan: 10_000, warnings: 30_000 };

/**
 * Whether a part of the picture goes. `drawn`: since when the map has drawn the same (null: not yet), `styled`: since when
 * it has its style (ms, any clock), `painted`: the map has just painted. By the clock alone the scan would go too soon:
 * a busy page seldom paints, and what the map showed last may be a fade that has only begun.
 */
export const partGoes = (part: keyof typeof LONGEST_MS, now: number, styled: number | null, drawn: number | null, painted: boolean) =>
  drawn != null ? part !== "scan" || (painted && now - drawn >= SETTLE_MS) : styled != null && now - styled >= LONGEST_MS[part];

/** The scan that came out after this one: the same radar and product, a few minutes later. */
export const isNextScan = (a: RadarFrame, b: RadarFrame) =>
  !a.forecast && !b.forecast && b.time > a.time && b.time - a.time <= 15 * 60_000 && a.id.slice(0, a.id.lastIndexOf("-")) === b.id.slice(0, b.id.lastIndexOf("-"));

/** How a picture drawn for one view has to be moved and stretched to lie right in another. */
export function shift(from: FlatView, to: FlatView): { x: number; y: number; scale: number } {
  const scale = to.scale / from.scale;
  return { x: to.x - from.x * scale, y: to.y - from.y * scale, scale };
}
