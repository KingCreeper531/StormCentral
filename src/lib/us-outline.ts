/** Whether a place is in the 48 contiguous states (and DC), to about half a kilometre: Detroit is, Windsor isn't. */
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
  last = { lat, lon, inside };
  return inside;
}
