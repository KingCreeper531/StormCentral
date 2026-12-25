/** Lengths and places along a path, in metres on flat ground around its first point: good to a few metres over a tornado's length. */
import type { LatLon } from "../geo";

export type XY = readonly [number, number];
const M_LAT = 110_574;

export function plane(origin: LatLon) {
  const m = 111_320 * Math.cos((origin.lat * Math.PI) / 180);
  return {
    to: (p: LatLon): XY => [(p.lon - origin.lon) * m, (p.lat - origin.lat) * M_LAT],
    from: ([x, y]: XY): LatLon => ({ lat: origin.lat + y / M_LAT, lon: origin.lon + x / m }),
  };
}

export const apart = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Metres from the start to each point. */
export function lengths(line: readonly XY[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1]! + apart(line[i - 1]!, line[i]!));
  return out;
}

/** The place `s` metres along. */
export function placeAt(line: readonly XY[], along: readonly number[], s: number): XY {
  let i = 1;
  while (i < line.length - 1 && along[i]! < s) i++;
  const [a, b] = [line[i - 1]!, line[i] ?? line[i - 1]!];
  const k = Math.min(1, Math.max(0, (s - along[i - 1]!) / Math.max((along[i] ?? 0) - along[i - 1]!, 1e-6)));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** The nearest place on the line: how far along, and how far off, in metres. */
export function nearestOn(line: readonly XY[], along: readonly number[], p: XY): { s: number; off: number } {
  let best = { s: 0, off: apart(line[0]!, p) };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-9)));
    const off = Math.hypot(a[0] + dx * k - p[0], a[1] + dy * k - p[1]);
    if (off < best.off) best = { s: along[i - 1]! + Math.hypot(dx, dy) * k, off };
  }
  return best;
}
