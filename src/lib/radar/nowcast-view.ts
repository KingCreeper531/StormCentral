/**
 * What the page and the worker both need for future radar (nowcast.ts has the
 * method): the lead times, which scans to measure, and the grid on the map.
 * Everybody's first page loads this file, so nothing here may bring in the
 * Stormy programs.
 */

import type { LatLon } from "../geo";
import type { MosaicAreaId } from "./areas";
import type { IntlRadarId } from "./intl";
import type { Reading } from "./reading";

/** Minutes between future frames, and how far ahead they go. */
export const NOWCAST_STEP_MIN = 10;
export const NOWCAST_MAX_MIN = 60;
/** Lead times of the future frames: 10, 20 … 60 minutes. */
export const NOWCAST_LEADS = Array.from({ length: NOWCAST_MAX_MIN / NOWCAST_STEP_MIN }, (_, i) => (i + 1) * NOWCAST_STEP_MIN);

/** The timeline's label for a future radar frame: "+30 min · Future". */
export const nowcastLabel = (leadMin: number, t: (s: string, vars: Record<string, string | number>) => string) => t("+{n} min · Future", { n: leadMin });

// ── Which scans ─────────────────────────────────────────────────────────────

/**
 * The two scans to measure motion between: the newest, and the one closest to
 * `targetMs` before it (4–40 min back; a longer gap measures motion more
 * precisely), else the one just before it.
 */
export function motionPair<T extends { time: number }>(frames: readonly T[], targetMs = 15 * 60_000): [T, T] | null {
  const newest = frames.at(-1);
  if (!newest || frames.length < 2) return null;
  let best: T | null = null;
  let err = Infinity;
  for (const f of frames.slice(0, -1)) {
    const gap = newest.time - f.time;
    if (gap < 4 * 60_000 || gap > 40 * 60_000) continue;
    const e = Math.abs(gap - targetMs);
    if (e < err) {
      best = f;
      err = e;
    }
  }
  if (!best) {
    const prev = frames.at(-2)!;
    const gap = newest.time - prev.time;
    if (gap >= 2 * 60_000 && gap <= 60 * 60_000) best = prev;
  }
  return best ? [best, newest] : null;
}

// ── The grid on the map ─────────────────────────────────────────────────────

const R = 6378137;
/** Web Mercator's world width in metres. */
export const WORLD_M = 2 * Math.PI * R;
const MAX_LAT = 85.05;
const clampLat = (lat: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
export const lonToX = (lon: number) => (R * lon * Math.PI) / 180;
export const latToY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (clampLat(lat) * Math.PI) / 360));
export const xToLon = (x: number) => (x / R) * (180 / Math.PI);
export const yToLat = (y: number) => (Math.atan(Math.exp(y / R)) * 2 - Math.PI / 2) * (180 / Math.PI);

/** A Web Mercator pixel grid over part of the map: bounds in metres, size in px. */
export interface Grid {
  west: number;
  south: number;
  east: number;
  north: number;
  width: number;
  height: number;
}

/** How much of a view its pictures go past it on each side: the map can move a little before they're made anew. */
export const VIEW_MARGIN = 0.15;

/**
 * The grid for a map view (`[west, south, east, north]` in degrees): the view
 * plus `margin` on each side, at
 * most `maxPx` on its longer side.
 */
export function viewGrid([w, s, e, n]: readonly [number, number, number, number], maxPx = 768, margin = VIEW_MARGIN): Grid {
  let west = lonToX(Math.max(-180, w));
  let east = lonToX(Math.min(180, e));
  let south = latToY(s);
  let north = latToY(n);
  const mx = (east - west) * margin;
  const my = (north - south) * margin;
  west = Math.max(-WORLD_M / 2, west - mx);
  east = Math.min(WORLD_M / 2, east + mx);
  south = Math.max(latToY(-MAX_LAT), south - my);
  north = Math.min(latToY(MAX_LAT), north + my);
  const aspect = (east - west) / Math.max(1, north - south);
  const width = Math.max(16, Math.round(aspect >= 1 ? maxPx : maxPx * aspect));
  const height = Math.max(16, Math.round(aspect >= 1 ? maxPx / aspect : maxPx));
  return { west, south, east, north, width, height };
}

/** How far past the map's edges rain is taken into account, km: what gets there within the hour at 80 mph. */
export const AHEAD_KM = 130;
/** The wider picture's pixels, km, at least: half the size of a download with the radar's own of 1 km, and no worse at the hour's rain. */
const WIDE_PIXEL_KM = 1.5;
const WIDE_MAX_PX = 400;

/**
 * The coarser grid around a view that holds what can get into it within the hour. Null when the view's own grid
 * reaches that far already: its margin is a part of the view, which on a map of a few states is enough, and on one of a
 * town is a quarter of an hour. Zoomed in, the one there was (`last`) still holds it all: no need for new pictures.
 */
export function wideGrid([w, s, e, n]: readonly [number, number, number, number], own: Grid, last: Grid | null = null): Grid | null {
  const mid = yToLat((latToY(s) + latToY(n)) / 2);
  // Metres on this map for each one on the ground.
  const stretch = 1 / Math.cos((mid * Math.PI) / 180);
  const by = AHEAD_KM * 1000 * stretch;
  const west = Math.max(-WORLD_M / 2, Math.min(own.west, lonToX(Math.max(-180, w)) - by));
  const east = Math.min(WORLD_M / 2, Math.max(own.east, lonToX(Math.min(180, e)) + by));
  const south = Math.max(latToY(-MAX_LAT), Math.min(own.south, latToY(s) - by));
  const north = Math.min(latToY(MAX_LAT), Math.max(own.north, latToY(n) + by));
  if (west >= own.west && east <= own.east && south >= own.south && north <= own.north) return null;
  const px = Math.max(WIDE_PIXEL_KM * 1000 * stretch, Math.max(east - west, north - south) / WIDE_MAX_PX);
  if (last && last.west <= west && last.south <= south && last.east >= east && last.north >= north && (last.east - last.west) / last.width < px * 1.5) return last;
  return { west, south, east, north, width: Math.round((east - west) / px), height: Math.round((north - south) / px) };
}

/** The zoom of the 512 px tiles a flat map shows at `zoom` (MapLibre rounds, and scales what lies between). */
export const mapTileZoom = (zoom: number) => Math.round(zoom);

/** A picture's place on the map, as MapLibre wants it: top-left, top-right, bottom-right, bottom-left. */
export type PictureCorners = [[number, number], [number, number], [number, number], [number, number]];

/** Whether a picture reaches all sides of a view (`[west, south, east, north]`), give or take a sliver. */
export function pictureCovers([nw, , se]: PictureCorners, [w, s, e, n]: readonly [number, number, number, number]): boolean {
  const x = (e - w) * 0.02;
  const y = (n - s) * 0.02;
  // Where the picture ends because the world does, there's nothing missing.
  return nw[0] <= Math.max(-180, w) + x && se[0] >= Math.min(180, e) - x && nw[1] >= Math.min(MAX_LAT, n) - y && se[1] <= Math.max(-MAX_LAT, s) + y;
}

export function gridCorners(g: Grid): PictureCorners {
  const w = xToLon(g.west);
  const e = xToLon(g.east);
  const n = yToLat(g.north);
  const s = yToLat(g.south);
  return [
    [w, n],
    [e, n],
    [e, s],
    [w, s],
  ];
}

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

// ── Worker messages ─────────────────────────────────────────────────────────

/** One scan as the worker fetches it. */
export interface NowcastSource {
  /** XYZ (`{z}/{x}/{y}`) or WMS (`{bbox-epsg-3857}`) template. */
  template: string;
  tileSize: number;
  minzoom: number;
  maxzoom: number;
}

/** Where a radar picture shows rain: NOAA's mosaic of an area, one radar's surroundings, or another country's. */
export type Eye = { area: MosaicAreaId } | { at: LatLon; km: number } | { abroad: IntlRadarId };

/** One radar mosaic of those on the map: two of its scans. */
export interface NowcastLayer {
  id: string;
  sees: Eye;
  older: NowcastSource;
  newer: NowcastSource;
  /** Minutes between the two scans. */
  gapMin: number;
  /** How much older its newest scan is than the one the lead times count from, in minutes. */
  behindMin: number;
}

/**
 * Why there's no estimate: `dry`, the radar sees no echoes here; `few`, too few or too unclear to follow;
 * `blind`, no radar sees the middle of the map, whatever it may see at its edges; `failed`, the scans didn't load; `none`, there's no estimate for this radar, or on this device.
 */
export type NowcastGap = "dry" | "few" | "failed" | "none" | "blind";

export interface NowcastJob {
  type: "run";
  id: number;
  /** The one that leads first: where two have an echo, the earlier one's shows. */
  layers: NowcastLayer[];
  grid: Grid;
  /** The wider area around it, for what gets there within the hour; null when the grid reaches that far itself. */
  wide: Grid | null;
  /** The zoom of the tiles the map has of these scans; null when it shows others, and a WMS draws a picture of the grid. */
  tilesAt: number | null;
  leads: number[];
}

/** Reads what the picture shows around a place (reading.ts). On its own: an estimate and a reading don't stop each other. */
export interface ReadingJob {
  type: "read";
  id: number;
  lat: number;
  lon: number;
  older: NowcastSource;
  newer: NowcastSource;
  gapMin: number;
}

export type NowcastRequest = NowcastJob | ReadingJob | { type: "cancel"; id: number };
/** Null: a picture didn't load. */
export type ReadingResponse = { id: number; reading: Reading | null };

export type NowcastResponse =
  /** `unknown`: the share of the map whose rain would come from where nothing was loaded or no radar looks (hatched). `without`: layers whose scans didn't load, or whose echoes had no motion to go by. */
  | { id: number; ok: true; frames: { lead: number; image: Blob; unknown: number }[]; without: string[] }
  /** Without `gap` it was given up for a newer job. */
  | { id: number; ok: false; gap?: NowcastGap; error?: string };
