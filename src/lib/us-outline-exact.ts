/**
 * Whether a place is in the 48 contiguous states (and DC), from their outline. By land to about half a kilometre: Detroit
 * is, Windsor isn't. Up to four kilometres off the coast count too: the outline misses piers, beaches and narrow islands.
 * Ask us-outline.ts: it knows most places without this, and loads it for the others.
 */
import { haversineKm } from "./geo";
import { US_OUTLINE } from "./us-outline-data";

export type Ring = { x: number[]; y: number[]; west: number; east: number; south: number; north: number };
let rings: Ring[] | null = null;

/** Differences of thousandths of a degree, five bits to a character (scripts/make-us-outline.mjs). */
export function unpack(s: string): Ring {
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

export const COAST_KM = 4;
/** [south, west, north, east] where the water's or the land's other side is Canada or Mexico: the outline alone decides there. */
export const BORDERS = [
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

/**
 * Towns, settlements and airfields the outline leaves out: [lat, lon, how far around in km]. All of them in the list
 * places are searched in (us-towns.test.ts); the National Weather Service said on December 25, 2026 that it warns there.
 */
export const ALSO = [
  [37.827, -75.992, 4], // Tangier, an island in the Chesapeake Bay
  [42.445, -82.874, 1.5], // Grosse Pointe Shores, on Lake St. Clair
  [45.189, -67.279, 0.4], // Calais, across the river from St. Stephen, New Brunswick
  // Islands far from the shore, or beyond the outline's rough one
  [43.764, -69.316, 4], // Monhegan, Maine
  [44.118, -68.361, 2], // Frenchboro, Maine
  [48.146, -88.482, 4], // Rock Harbor, Isle Royale
  [45.877, -84.644, 2], // British Landing, Mackinac Island
  [41.678, -82.847, 1.5], // Rattlesnake Island, Ohio
  [41.74, -83.106, 2], // Jerusalem Township, Ohio
  // Along the Rio Grande and Arizona's line
  [26.244, -98.562, 0.5], // Los Ebanos
  [26.061, -97.892, 0.7], // Rio Rico
  [29.122, -103.523, 0.5], // Santa Elena Crossing
  [29.399, -102.819, 0.5], // Stillwell Crossing
  [29.449, -102.829, 0.5], // Heath Canyon
  [29.824, -104.606, 0.5], // Chinati
  [30.827, -105.316, 0.5], // Indian Hot Springs
  [31.941, -113.017, 0.3], // Quitobaquito
  // Along the rivers and lakes between Michigan, New York and Ontario
  [42.051, -83.188, 0.7], // Maple Beach and Milleville Beach
  [42.551, -82.604, 0.5], // Clays Landing
  [42.66, -82.762, 1], // Lottivue
  [42.656, -82.779, 1], // Point Lakeview
  [42.996, -79.016, 0.4], // Sheenwater
  [46.437, -84.584, 1], // Bay Mills
  [46.338, -84.124, 0.7], // Homestead
  // Along the rest of the line with Canada
  [44.957, -67.043, 0.7], // Pleasant Point, Maine
  [44.978, -67.052, 0.5], // the road north of it
  [45.267, -67.477, 0.4], // Kelleyland
  [47.188, -67.959, 0.4], // Keegan and Kennedy Terrace
  [45.005, -72.141, 0.3], // Beebe Plain, Vermont
  [45.005, -72.171, 0.3], // North Derby
  [45.01, -71.794, 0.3], // Norton
  [45.004, -72.222, 0.3], // the shore of Lake Memphremagog, up to the line
  [48.009, -89.71, 0.4], // Pigeon River, Minnesota
  [48.051, -91.44, 0.4], // Prairie Portage
  [48.626, -93.837, 0.4], // Indus
  [48.837, -94.698, 0.5], // Wheelers Point
] as const;

/** The same for the neighbours' towns it takes in, the only two of the list. */
export const NOT = [
  [47.254, -68.606, 0.6], // Clair, New Brunswick, across from Fort Kent
  [32.7, -114.733, 0.6], // Los Algodones, Baja California
] as const;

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

export function insideOutline(lat: number, lon: number): boolean {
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
  const near = (list: typeof ALSO | typeof NOT) => list.some(([y, x, km]) => haversineKm({ lat, lon }, { lat: y, lon: x }) <= km);
  inside = (inside && !near(NOT)) || near(ALSO);
  last = { lat, lon, inside };
  return inside;
}
