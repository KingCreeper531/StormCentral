/**
 * Whether a place is in the 48 contiguous states (and DC). By land to about half a kilometre: Detroit is, Windsor isn't.
 * Up to four kilometres off the coast count too: the outline misses piers, beaches and narrow islands.
 */
import { haversineKm } from "./geo";
import { US_OUTLINE } from "./us-outline-data";

type Ring = { x: number[]; y: number[]; west: number; east: number; south: number; north: number };
let rings: Ring[] | null = null;

/** Differences of thousandths of a degree, five bits to a character (scripts/make-us-outline.mjs). */
function unpack(s: string): Ring {
  const at = [0, 0];
  const out: [number[], number[]] = [[], []];
  let k = 0;
  let n = 0;
  let shift = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) - 63;
    n |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    at[k]! += n & 1 ? ~(n >> 1) : n >> 1;
    out[k]!.push(at[k]! / 1000);
    k = 1 - k;
    n = shift = 0;
  }
  const [x, y] = out;
  return { x, y, west: Math.min(...x), east: Math.max(...x), south: Math.min(...y), north: Math.max(...y) };
}

const COAST_KM = 4;
/** [south, west, north, east] where the water's or the land's other side is Canada or Mexico: the outline alone decides there. */
const BORDERS = [
  [24, -126, 32.54, -117.05], // Tijuana
  [24, -117.05, 32.73, -98.2], // Mexicali to Reynosa
  [24, -98.2, 26.1, -97.14], // the mouth of the Rio Grande
  [48.95, -126, 50, -66], // the 49th parallel
  [47.9, -96, 48.95, -88.3], // Lake of the Woods to Lake Superior
  [45.8, -84.8, 46.8, -83.4], // St. Marys River
  [41.95, -83.3, 43.1, -82.35], // Detroit and St. Clair rivers
  [41.67, -82.87, 41.95, -82.35], // the islands of Lake Erie
  [42.8, -79.2, 43.35, -78.85], // Niagara River
  [43.9, -76.7, 48.95, -71.5], // St. Lawrence River to New Hampshire
  [44.7, -71.5, 48.95, -66], // Maine
] as const;

/** Towns the outline leaves out: [lat, lon, how far around in km]. The only three of 31,553. */
const ALSO = [
  [37.827, -75.992, 4], // Tangier, an island in the Chesapeake Bay
  [42.445, -82.874, 1.5], // Grosse Pointe Shores, on Lake St. Clair
  [45.189, -67.279, 0.4], // Calais, across the river from St. Stephen, New Brunswick
] as const;

/** The outline itself, and the towns it leaves out: for who needs all of the 48 states at once (forecast-server/grid.ts). */
export const outline = () => ({ rings: (rings ??= US_OUTLINE.map(unpack)), also: ALSO });

/** Whether the outline comes within `COAST_KM` of a place. */
function nearLand(lat: number, lon: number): boolean {
  const ky = 111.2;
  const kx = ky * Math.cos((lat * Math.PI) / 180);
  for (const { x, y, west, east, south, north } of rings!) {
    if ((west - lon) * kx > COAST_KM || (lon - east) * kx > COAST_KM || (south - lat) * ky > COAST_KM || (lat - north) * ky > COAST_KM) continue;
    for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
      const [ax, ay] = [(x[j]! - lon) * kx, (y[j]! - lat) * ky];
      const [dx, dy] = [(x[i]! - x[j]!) * kx, (y[i]! - y[j]!) * ky];
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
      if (Math.hypot(ax + t * dx, ay + t * dy) <= COAST_KM) return true;
    }
  }
  return false;
}

let last: { lat: number; lon: number; inside: boolean } | null = null;

export function in48States(lat: number, lon: number): boolean {
  if (!(lat > 24 && lat < 50 && lon > -126 && lon < -66)) return false;
  if (last?.lat === lat && last.lon === lon) return last.inside;
  rings ??= US_OUTLINE.map(unpack);
  let inside = false;
  for (const { x, y, west, east, south, north } of rings) {
    if (lon < west || lon > east || lat < south || lat > north) continue;
    for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
      if (y[i]! > lat !== y[j]! > lat && lon < ((x[j]! - x[i]!) * (lat - y[i]!)) / (y[j]! - y[i]!) + x[i]!) inside = !inside;
    }
  }
  if (!inside && !BORDERS.some(([south, west, north, east]) => lat >= south && lat <= north && lon >= west && lon <= east)) inside = nearLand(lat, lon);
  inside ||= ALSO.some(([y, x, km]) => haversineKm({ lat, lon }, { lat: y, lon: x }) <= km);
  last = { lat, lon, inside };
  return inside;
}
