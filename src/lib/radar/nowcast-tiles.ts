/** Which tiles make up a view and how they are asked for: for the workers that work the pictures out. */
import { type Grid, yToLat, WORLD_M, R } from "./nowcast-view";

/** Ground distance across one grid pixel at the grid's middle latitude, km. */
export function kmPerPixel(g: Grid): number {
  const lat = yToLat((g.north + g.south) / 2);
  return (((g.east - g.west) / g.width) * Math.cos((lat * Math.PI) / 180)) / 1000;
}
/**
 * How much to coarsen the grid for motion: pixels of at least `minKm` (so a
 * fast storm's shift between scans fits the search window) and at most
 * `maxSide` px on the longer side (so matching stays quick).
 */
export function motionFactor(g: Grid, minKm = 2, maxSide = 384): number {
  return Math.max(1, Math.ceil(minKm / Math.max(1e-6, kmPerPixel(g))), Math.ceil(Math.max(g.width, g.height) / maxSide));
}
/**
 * The tile zoom whose pixels are at least as fine as the grid's, within the
 * source's zoom range, backed off while that would take more than `maxTiles`.
 */
export function tileZoom(g: Grid, minzoom: number, maxzoom: number, tileSize = 256, maxTiles = 24): number {
  const wanted = Math.ceil(Math.log2((WORLD_M * g.width) / (tileSize * (g.east - g.west))));
  let z = Math.max(minzoom, Math.min(maxzoom, wanted));
  while (z > minzoom && tilesFor(g, z, tileSize).tiles.length > maxTiles) z--;
  return z;
}
/**
 * The tiles covering the grid at zoom `z`, each with its offset in a canvas of
 * `width`×`height` px at that zoom whose top-left is the grid's.
 */
export function tilesFor(g: Grid, z: number, tileSize = 256): { tiles: { z: number; x: number; y: number; px: number; py: number }[]; width: number; height: number } {
  const world = tileSize * 2 ** z;
  const X = (m: number) => ((m + WORLD_M / 2) / WORLD_M) * world;
  const Y = (m: number) => ((WORLD_M / 2 - m) / WORLD_M) * world;
  const left = X(g.west);
  const top = Y(g.north);
  const right = X(g.east);
  const bottom = Y(g.south);
  const n = 2 ** z;
  const tiles: { z: number; x: number; y: number; px: number; py: number }[] = [];
  // A grid that ends where a tile does isn't on the next one, whatever the rounding says.
  for (let ty = Math.max(0, Math.floor((top + 1e-3) / tileSize)); ty <= Math.min(n - 1, Math.floor((bottom - 1e-3) / tileSize)); ty++)
    for (let tx = Math.floor((left + 1e-3) / tileSize); tx <= Math.floor((right - 1e-3) / tileSize); tx++)
      tiles.push({ z, x: ((tx % n) + n) % n, y: ty, px: tx * tileSize - left, py: ty * tileSize - top });
  return { tiles, width: right - left, height: bottom - top };
}
/** An XYZ tile template filled in. */
export const tileUrl = (template: string, t: { z: number; x: number; y: number }) =>
  template.replace("{z}", String(t.z)).replace("{x}", String(t.x)).replace("{y}", String(t.y));
/**
 * A WMS GetMap template (`{bbox-epsg-3857}`) for one tile. The box is worked out and written the way MapLibre does, to
 * the last digit: that makes it the address the map asked for, so the picture comes from the browser's cache.
 */
export function wmsTileUrl(template: string, { z, x, y }: { z: number; x: number; y: number }): string {
  const half = Math.PI * R;
  const metres = (px: number) => px * ((2 * half) / 256 / Math.pow(2, z)) - half;
  const row = Math.pow(2, z) - y - 1;
  return template.replace("{bbox-epsg-3857}", [metres(x * 256), metres(row * 256), metres((x + 1) * 256), metres((row + 1) * 256)].join(","));
}
/** A WMS GetMap template (`{bbox-epsg-3857}`) as one image of the whole grid. */
export const wmsUrl = (template: string, g: Grid) =>
  template
    .replace("{bbox-epsg-3857}", [g.west, g.south, g.east, g.north].map((v) => v.toFixed(1)).join(","))
    .replace(/([?&])width=\d+/i, `$1width=${g.width}`)
    .replace(/([?&])height=\d+/i, `$1height=${g.height}`);
