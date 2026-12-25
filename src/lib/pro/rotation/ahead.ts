/**
 * Where the rotation can be in the next minutes: a circle around each place ahead, as wide as the measured errors
 * (trial-3d/rotation/RESULT.md), and everything from the column's place now to there. It holds about 90 of 100 surveyed
 * tornadoes that had been followed until then. Outside it isn't safe.
 *
 * Km east and north of the radar.
 */
import type { Motion } from "./track";

/** Minutes after the scan, and the radius that held 90 of 100 at each (km), near the radar and far from it. */
export interface Radii {
  leads: number[];
  near: number[];
  far: number[];
}

/** The larger of what the two parts of the measurement gave (trial-3d/rotation/radii.json). */
export const RADII: Radii = { leads: [0, 5, 10, 15, 20], near: [5.75, 5.75, 10.79, 10.79, 23.06], far: [6.75, 7.92, 13.29, 20.42, 20.42] };

export const FAR_KM = 40 * 1.609344;

/** The radius so many minutes after the scan. Past the last one that was measured it goes on growing as fast as before. */
export function radiusAt(r: Radii, fromRadarKm: number, minutes: number): number {
  const v = fromRadarKm >= FAR_KM ? r.far : r.near, t = r.leads, n = t.length;
  let i = 1;
  while (i < n - 1 && t[i]! < minutes) i++;
  const w = Math.max(0, (minutes - t[i - 1]!) / (t[i]! - t[i - 1]!));
  return Math.max(v[0]!, v[i - 1]! + (v[i]! - v[i - 1]!) * w);
}

export interface Now {
  /** The place the beam saw, and how many minutes ago. */
  x: number;
  y: number;
  ageMin: number;
  motion: Motion;
}

type P = [number, number];

/** The area from now until so many minutes from now, as a closed ring. */
export function areaAhead(now: Now, minutes: number, radii: Radii): P[] {
  const away = Math.hypot(now.x, now.y), points: P[] = [];
  for (let k = 0; k <= 5; k++) {
    const t = now.ageMin + (minutes * k) / 5, r = radiusAt(radii, away, t);
    const x = now.x + now.motion.east * t, y = now.y + now.motion.north * t;
    // A little outside, so that the straight pieces between the corners don't cut into the circle.
    for (let a = 0; a < 48; a++) points.push([x + (r / Math.cos(Math.PI / 48)) * Math.cos((a * Math.PI) / 24), y + (r / Math.cos(Math.PI / 48)) * Math.sin((a * Math.PI) / 24)]);
  }
  const ring = hull(points);
  return [...ring, ring[0]!];
}

/** The convex outline, counterclockwise. */
function hull(points: P[]): P[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (from: P[]) => {
    const h: P[] = [];
    for (const q of from) {
      while (h.length > 1 && turn(h.at(-2)!, h.at(-1)!, q) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

export function inside([x, y]: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
