/**
 * How far the next hour's estimate has to look, and where radar pictures say nothing. They are as empty there as over dry land, and rain that comes from there within
 * the hour would be missing from the estimate without a word. So the worker marks those pixels before it moves them.
 */
import { haversineKm, type LatLon } from "../geo";
import { MOSAIC_AREAS, SEES_KM, SITES, type MosaicAreaId } from "./areas";
import { INTL_RADARS } from "./intl";
import { UNKNOWN } from "./nowcast";
import { latToY, lonToX, MAX_LAT, WORLD_M, xToLon, yToLat, type Eye, type Grid } from "./nowcast-view";

const KM_PER_DEG = 111;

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
  if (last && last.west <= west && last.south <= south && last.east >= east && last.north >= north && (last.east - last.west) / last.width < px * 1.2) return last;
  return { west, south, east, north, width: Math.round((east - west) / px), height: Math.round((north - south) / px) };
}

/** How far inside of what these areas' radars see a place is, km; below 0 none of them sees it. */
function kmInSight(p: LatLon, areas: ReadonlySet<MosaicAreaId>): number {
  let best = -Infinity;
  for (const r of SITES) if (areas.has(r.area)) best = Math.max(best, Math.min(SEES_KM, r.reach) - haversineKm(p, r));
  return best;
}

const NOAA_BOXES = [MOSAIC_AREAS.conus.bounds, MOSAIC_AREAS.alaska.bounds];
/** How far inside a box a place is, about, km; below 0 it's outside. */
const within = ({ lat, lon }: LatLon, [w, s, e, n]: readonly [number, number, number, number]) => Math.min(lat - s, n - lat, lon - w, e - lon) * KM_PER_DEG;

/** How far inside of what these radars see a place is, km; below 0 it's outside. */
export function sightOf(eyes: readonly Eye[]): (p: LatLon) => number {
  const areas = new Set<MosaicAreaId>(eyes.flatMap((e) => ("area" in e ? [e.area] : [])));
  const others = eyes.flatMap((e): ((p: LatLon) => number)[] => {
    if ("at" in e) return [(p) => e.km - haversineKm(p, e.at)];
    if (!("abroad" in e)) return [];
    const { bounds, beyondNoaa } = INTL_RADARS[e.abroad];
    // Its picture is only used past NOAA's (keepBeyondNoaa): what's within that has been taken out, and isn't seen by it.
    if (beyondNoaa) return [(p) => Math.min(...NOAA_BOXES.map((box) => -within(p, box)), Math.max(...beyondNoaa.radars.map((r) => beyondNoaa.reachKm - haversineKm(p, r))))];
    return [(p) => within(p, bounds)];
  });
  return (p) => Math.max(areas.size ? kmInSight(p, areas) : -Infinity, ...others.map((f) => f(p)));
}

/** Between two of these many points along the longer side it's worked out by how near they are. */
const POINTS = 64;

/** 1 for each pixel of the grid whose place none of these radars sees. */
export function unseen(g: Grid, sight: (p: LatLon) => number): Uint8Array {
  const step = Math.max(1, Math.max(g.width, g.height) / POINTS);
  const cols = Math.ceil(g.width / step) + 1;
  const rows = Math.ceil(g.height / step) + 1;
  const km = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const lat = yToLat(g.north - ((r * step) / g.height) * (g.north - g.south));
    for (let c = 0; c < cols; c++) km[r * cols + c] = Math.max(-1e4, sight({ lat, lon: xToLon(g.west + ((c * step) / g.width) * (g.east - g.west)) }));
  }
  const out = new Uint8Array(g.width * g.height);
  for (let y = 0, i = 0; y < g.height; y++) {
    const r = Math.floor((y + 0.5) / step);
    const fy = (y + 0.5) / step - r;
    for (let x = 0; x < g.width; x++, i++) {
      const c = Math.floor((x + 0.5) / step);
      const fx = (x + 0.5) / step - c;
      const k = r * cols + c;
      out[i] = +((km[k]! * (1 - fx) + km[k + 1]! * fx) * (1 - fy) + (km[k + cols]! * (1 - fx) + km[k + cols + 1]! * fx) * fy < 0);
    }
  }
  return out;
}

/** Marks what the picture leaves empty where nobody looks. An echo from there still counts: radar sees tall storms from far off. */
export function markUnseen(rgba: Uint8ClampedArray, blind: Uint8Array) {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, blind.length);
  for (let i = 0; i < blind.length; i++) if (blind[i] && !(px[i]! >>> 24)) px[i] = UNKNOWN;
}

/** A place that no radar sees stays as the radar's own picture has it, empty: that it knows nothing there is nothing new. */
export function leaveUnseen(rgba: Uint8ClampedArray, blind: Uint8Array) {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, blind.length);
  for (let i = 0; i < blind.length; i++) if (blind[i] && px[i] === UNKNOWN) px[i] = 0;
}
