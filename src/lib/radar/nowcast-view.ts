/**
 * What the page and the worker both need for future radar (nowcast.ts has the
 * method): the lead times, which scans to measure, and the grid on the map.
 * Everybody's first page loads this file, so nothing here may bring in the
 * Stormy programs.
 */

import type { LatLon } from "../geo";
import type { MosaicAreaId } from "./areas";
import type { MapRadarId } from "./intl";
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

export const R = 6378137;
/** Web Mercator's world width in metres. */
export const WORLD_M = 2 * Math.PI * R;
export const MAX_LAT = 85.05;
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
export type Eye = { area: MosaicAreaId } | { at: LatLon; km: number } | { abroad: MapRadarId };

/** The same in places, which is all the worker needs to know: near enough to one of these radars and in none of the boxes `without` ([w, s, e, n]), or inside of `box`. */
export type Sight = { radars: readonly (LatLon & { km: number })[]; without?: readonly Bounds[] } | { box: Bounds };
type Bounds = readonly [number, number, number, number];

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

/** As the worker gets it. */
export type SeenLayer = Omit<NowcastLayer, "sees"> & { sees: Sight };

/** Older than this, in minutes, the picture doesn't say what's here now, nor that nothing is coming. */
export const OLD_MIN = 20;
/** With no connection for a newer one, "rain here now" stands no longer than a picture is old on an ordinary day. */
export const OFFLINE_OLD_MIN = 6;

/**
 * Why there's no estimate: `dry`, the radar sees no echoes here; `few`, too few or too unclear to follow;
 * `blind`, no radar sees the middle of the map, whatever it may see at its edges; `failed`, the scans didn't load; `none`, there's no estimate for this radar, or on this device.
 */
export type NowcastGap = "dry" | "few" | "failed" | "none" | "blind";

export interface NowcastJob {
  type: "run";
  id: number;
  /** The one that leads first: where two have an echo, the earlier one's shows. */
  layers: SeenLayer[];
  grid: Grid;
  /** The map's view, [west, south, east, north] in degrees: what's near enough to get there within the hour is worked out from it. */
  view: readonly [number, number, number, number];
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
  /** With `gapMin`, how much older: for the motion. Without one only what's here is asked, and nothing is said of what comes or goes. */
  older?: NowcastSource;
  newer: NowcastSource;
  gapMin?: number;
}

export type NowcastRequest = NowcastJob | ReadingJob | { type: "cancel"; id: number };
/** Null: a picture didn't load. */
export type ReadingResponse = { id: number; reading: Reading | null };

export type NowcastResponse =
  /** `unknown`: the share of the map whose rain would come from where nothing was loaded or no radar looks (hatched). `without`: layers whose scans didn't load, or whose echoes had no motion to go by. */
  | { id: number; ok: true; frames: { lead: number; image: Blob; unknown: number }[]; without: string[] }
  /** Without `gap` it was given up for a newer job. */
  | { id: number; ok: false; gap?: NowcastGap; error?: string };
