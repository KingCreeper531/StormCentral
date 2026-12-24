/** The estimate's wider picture put together from what the map has loaded anyway. For the worker (nowcast.worker.ts). The sentence (reading.ts) has a picture of its own: one way of reading is easier to keep right than two. */
import { latToY, lonToX, tilesFor, WORLD_M, type Grid, type NowcastSource } from "./nowcast-view";

/**
 * The tiles' pixels against the grid's, at most. Measured with the sentence: read from tiles twice as fine, 4 of 38 rainy places said something else
 * than from a picture of their own; that one moved by half a pixel did so for 6. Tiles as coarse as the grid did it more often.
 */
const FINER = 0.6;
/** What makes one picture of it all as good: more strips than `strips`, or more of the grid than `missing` that isn't on the map. */
export interface Worth {
  strips: number;
  missing: number;
}

/**
 * How to put a grid together from the tiles a map has loaded for its view, and pictures of the strips beside them:
 * on the grid's own pixels. Null where that isn't worth it, or the map's tiles are too coarse.
 */
export function fromMap(g: Grid, src: Pick<NowcastSource, "minzoom" | "maxzoom" | "tileSize">, { view: [w, s, e, n], z: at }: { view: readonly [number, number, number, number]; z: number }, worth: Worth): { cover: ReturnType<typeof tilesFor>; strips: (Grid & { x: number; y: number })[] } | null {
  const z = Math.max(src.minzoom, Math.min(src.maxzoom, at));
  const tile = WORLD_M / 2 ** z;
  const mx = (g.east - g.west) / g.width;
  const my = (g.north - g.south) / g.height;
  if (tile / src.tileSize > mx * FINER) return null;
  // The map's tiles, on the grid's pixels: whole ones only, so what's cut by their edge comes with the strip.
  const down = (m: number) => Math.floor((m + WORLD_M / 2) / tile) * tile - WORLD_M / 2;
  const up = (m: number) => Math.ceil((m + WORLD_M / 2) / tile) * tile - WORLD_M / 2;
  const clamp = (v: number, most: number) => Math.min(most, Math.max(0, v));
  const left = clamp(Math.ceil((down(lonToX(w)) - g.west) / mx - 1e-6), g.width);
  const right = clamp(Math.floor((up(lonToX(e)) - g.west) / mx + 1e-6), g.width);
  const top = clamp(Math.ceil((g.north - up(latToY(n))) / my - 1e-6), g.height);
  const bottom = clamp(Math.floor((g.north - down(latToY(s))) / my + 1e-6), g.height);
  if (right <= left || bottom <= top || (right - left) * (bottom - top) < g.width * g.height * (1 - worth.missing)) return null;
  const strip = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, west: g.west + x * mx, east: g.west + (x + width) * mx, north: g.north - y * my, south: g.north - (y + height) * my });
  const strips = [strip(0, 0, g.width, top), strip(0, bottom, g.width, g.height - bottom), strip(0, top, left, bottom - top), strip(right, top, g.width - right, bottom - top)].filter((p) => p.width > 0 && p.height > 0);
  if (strips.length > worth.strips) return null;
  const inner = strip(left, top, right - left, bottom - top);
  const cover = tilesFor(g, z, src.tileSize);
  const world = src.tileSize * 2 ** z;
  const px = (m: number) => ((m + WORLD_M / 2) / WORLD_M) * world;
  const [x0, x1, y0, y1] = [px(inner.west) - px(g.west), px(inner.east) - px(g.west), px(g.north) - px(inner.north), px(g.north) - px(inner.south)];
  const tiles = cover.tiles.filter((t) => t.px < x1 - 1e-3 && t.px + src.tileSize > x0 + 1e-3 && t.py < y1 - 1e-3 && t.py + src.tileSize > y0 + 1e-3);
  return { cover: { ...cover, tiles }, strips };
}

/** Larger than this many pixels, one whole picture is easier on a device's memory than its tiles laid together. */
const SHEET_MAX = 16_000_000;

/**
 * The sheet the tiles are laid on, no larger than they are together, and where it lies on the grid (in the grid's
 * pixels, to the fraction). A single radar's tiles are so fine that the whole area at their sharpness can be 74 million
 * pixels, though the map shows only the middle. Null when the tiles alone are too many.
 */
export function sheetOf({ tiles, width, height }: ReturnType<typeof tilesFor>, tileSize: number, g: Grid) {
  const left = Math.min(...tiles.map((t) => t.px));
  const top = Math.min(...tiles.map((t) => t.py));
  const w = Math.max(...tiles.map((t) => t.px)) - left + tileSize;
  const h = Math.max(...tiles.map((t) => t.py)) - top + tileSize;
  if (w * h > SHEET_MAX) return null;
  const [kx, ky] = [g.width / width, g.height / height];
  // Tiles lie whole tiles apart: rounding only takes away what adding fractions left over.
  return { width: Math.round(w), height: Math.round(h), at: tiles.map((t) => [Math.round(t.px - left), Math.round(t.py - top)] as const), on: [left * kx, top * ky, Math.round(w) * kx, Math.round(h) * ky] as const };
}
