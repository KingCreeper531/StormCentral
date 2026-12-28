import type { Geometry } from "geojson";
import { EARTH_KM, type LatLon, type PolygonalGeometry } from "./geo";

/** [west, south, east, north] */
export type Box = readonly [number, number, number, number];

const measured = new WeakMap<Geometry, { box: Box; points: number }>();

/**
 * The box a shape lies in, and how many points it has. Worked out once for each shape: the list beside the map, the
 * map and the picture that stands in for it all ask, and all the country's warnings are 150,000 points.
 */
export function measure(g: Geometry): { box: Box; points: number } {
  const kept = measured.get(g);
  if (kept) return kept;
  let [w, s, e, n, points] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  // Whole lines at a time: a call for every single point takes a phone three times as long.
  const line = (c: readonly (readonly number[])[]) => {
    points += c.length;
    for (let i = 0; i < c.length; i++) {
      const p = c[i]!;
      const x = p[0]!;
      const y = p[1]!;
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  };
  if (g.type === "Point") line([g.coordinates]);
  else if (g.type === "LineString" || g.type === "MultiPoint") line(g.coordinates);
  else if (g.type === "Polygon" || g.type === "MultiLineString") g.coordinates.forEach(line);
  else if (g.type === "MultiPolygon") for (const rings of g.coordinates) rings.forEach(line);
  const got = { box: [w, s, e, n] as const, points };
  measured.set(g, got);
  return got;
}

const RAD = Math.PI / 180;

/**
 * False where all of a shape is surely farther than `km` from `p`, by the box it lies in. The real distance goes along
 * every edge, which takes a phone a quarter of a second for all the country's warnings; this rules out nearly all of them.
 */
export function mayBeWithin(g: PolygonalGeometry, p: LatLon, km: number): boolean {
  const [w, s, e, n] = measure(g).box;
  // Nothing in it, or once around the world: the box says nothing.
  if (!(e - w <= 180)) return true;
  const reach = (km * 1.001) / EARTH_KM;
  if (Math.max(s - p.lat, p.lat - n) * RAD > reach) return false;
  // How far east or west it begins, whichever way round is shorter.
  const from = (((w - p.lon) % 360) + 360) % 360;
  const to = from + (e - w);
  const apart = to >= 360 ? 0 : Math.min(from, 360 - to) * RAD;
  // To that meridian, or to the pole where it's more than a quarter around.
  const least = apart < Math.PI / 2 ? Math.asin(Math.cos(p.lat * RAD) * Math.sin(apart)) : Math.PI / 2 - Math.abs(p.lat * RAD);
  return least <= reach;
}
