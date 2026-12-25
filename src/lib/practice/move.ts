/**
 * Moving a real storm to another town: everything about it is kept as kilometers east and north of one point on the
 * tornado's track, and that point is put on the place. The storm keeps its size, its shape and its direction; only
 * where it stands changes. No data is made up for the place.
 */
import type { LatLon } from "../geo";

const R_EARTH_KM = 6371.0088;

/** Kilometers from a point. */
export interface Offset {
  east: number;
  north: number;
}

const DEG = Math.PI / 180;

/** The place this far away over the ground, as the crow flies. */
export function fromOffset(at: LatLon, { east, north }: Offset): LatLon {
  const c = Math.hypot(east, north) / R_EARTH_KM;
  if (c === 0) return { lat: at.lat, lon: at.lon };
  const bearing = Math.atan2(east, north);
  const p = at.lat * DEG;
  const lat = Math.asin(Math.sin(p) * Math.cos(c) + Math.cos(p) * Math.sin(c) * Math.cos(bearing));
  const lon = at.lon * DEG + Math.atan2(Math.sin(bearing) * Math.sin(c) * Math.cos(p), Math.cos(c) - Math.sin(p) * Math.sin(lat));
  return { lat: lat / DEG, lon: ((lon / DEG + 540) % 360) - 180 };
}

/** The other way: how far east and north of `at` a point is. */
export function toOffset(at: LatLon, to: LatLon): Offset {
  const p1 = at.lat * DEG;
  const p2 = to.lat * DEG;
  const dl = (to.lon - at.lon) * DEG;
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const km = 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
  const bearing = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  return { east: km * Math.sin(bearing), north: km * Math.cos(bearing) };
}

/** Points of the real storm as they stand around the place. */
export const moved = (points: readonly LatLon[], from: LatLon, to: LatLon): LatLon[] => points.map((p) => fromOffset(to, toOffset(from, p)));

/** The corners of a square around the place, as the map takes a picture's: top left, top right, bottom right, bottom left. */
export function corners(at: LatLon, radiusKm: number): [[number, number], [number, number], [number, number], [number, number]] {
  const corner = (east: number, north: number): [number, number] => {
    const p = fromOffset(at, { east: east * radiusKm, north: north * radiusKm });
    return [p.lon, p.lat];
  };
  return [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
}
