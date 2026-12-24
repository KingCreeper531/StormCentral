/**
 * Where radar pictures say nothing. They are as empty there as over dry land, and rain that comes from there within
 * the hour would be missing from the estimate without a word. So the worker marks those pixels before it moves them.
 */
import { haversineKm, type LatLon } from "../geo";
import { kmInSight, type MosaicAreaId } from "./areas";
import { INTL_RADARS } from "./intl";
import { UNKNOWN } from "./nowcast";
import { xToLon, yToLat, type Eye, type Grid } from "./nowcast-view";

const KM_PER_DEG = 111;

/** How far inside of what these radars see a place is, km; below 0 it's outside. */
export function sightOf(eyes: readonly Eye[]): (p: LatLon) => number {
  const areas = new Set<MosaicAreaId>(eyes.flatMap((e) => ("area" in e ? [e.area] : [])));
  const others = eyes.flatMap((e): ((p: LatLon) => number)[] => {
    if ("at" in e) return [(p) => e.km - haversineKm(p, e.at)];
    if (!("abroad" in e)) return [];
    const { bounds, beyondNoaa } = INTL_RADARS[e.abroad];
    if (beyondNoaa) return [(p) => Math.max(...beyondNoaa.radars.map((r) => beyondNoaa.reachKm - haversineKm(p, r)))];
    const [w, s, east, n] = bounds;
    return [({ lat, lon }) => Math.min(lat - s, n - lat, lon - w, east - lon) * KM_PER_DEG];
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
