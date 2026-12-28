/** Geodesy helpers. Coordinates follow GeoJSON order ([lon, lat]) unless named. */

export interface LatLon {
  lat: number;
  lon: number;
}

const R_EARTH_KM = 6371.0088;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing from a to b, degrees clockwise from north. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lon - a.lon);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Point `km` from `p` along initial bearing `deg` (great circle). */
export function destination(p: LatLon, deg: number, km: number): LatLon {
  const δ = km / R_EARTH_KM;
  const θ = toRad(deg);
  const φ1 = toRad(p.lat);
  const λ1 = toRad(p.lon);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: toDeg(φ2), lon: ((toDeg(λ2) + 540) % 360) - 180 };
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;

export function compassPoint(deg: number): (typeof COMPASS)[number] {
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS[i] as (typeof COMPASS)[number];
}

type Ring = ReadonlyArray<readonly [number, number] | readonly number[]>;

/** Ray-casting point-in-ring (ring may be open or closed). */
export function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as readonly number[] as [number, number];
    const [xj, yj] = ring[j] as readonly number[] as [number, number];
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Polygon with holes: inside outer ring and outside every hole. */
export function pointInPolygon(lon: number, lat: number, rings: ReadonlyArray<Ring>): boolean {
  const [outer, ...holes] = rings;
  if (!outer || !pointInRing(lon, lat, outer)) return false;
  return !holes.some((h) => pointInRing(lon, lat, h));
}

export type PolygonalGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export function geometryContains(geometry: PolygonalGeometry | null | undefined, p: LatLon): boolean {
  if (!geometry) return false;
  if (geometry.type === "Polygon") return pointInPolygon(p.lon, p.lat, geometry.coordinates);
  if (geometry.type === "MultiPolygon") return geometry.coordinates.some((poly) => pointInPolygon(p.lon, p.lat, poly));
  return false;
}

/** The longitude nearest `ref` (within 180°) that means the same place, so nothing jumps at the date line. */
const nearLon = (lon: number, ref: number) => lon - 360 * Math.round((lon - ref) / 360);

/** The point `f` (0–1) of the way from a to b, straight on the map: for short stretches. */
export function interpolate(a: LatLon, b: LatLon, f: number): LatLon {
  const lon = a.lon + (nearLon(b.lon, a.lon) - a.lon) * f;
  return { lat: a.lat + (b.lat - a.lat) * f, lon: nearLon(lon, 0) };
}

/** Distance (km) from p to the nearest point of the segment a–b. */
function distanceToSegmentKm(p: LatLon, a: LatLon, b: LatLon): number {
  // The nearest point is found on a flat map centred on p, then measured properly.
  const k = Math.cos(toRad(p.lat));
  const ax = (nearLon(a.lon, p.lon) - p.lon) * k;
  const ay = a.lat - p.lat;
  const bx = (nearLon(b.lon, p.lon) - p.lon) * k;
  const by = b.lat - p.lat;
  const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
  const f = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / len2));
  return haversineKm(p, interpolate(a, b, f));
}

/** Distance (km) from p to the nearest edge of a polygonal geometry; 0 inside it. */
export function distanceToGeometryKm(geometry: PolygonalGeometry, p: LatLon): number {
  return geometryContains(geometry, p) ? 0 : distanceToEdgeKm(geometry, p);
}

/** The same, also from inside. */
export function distanceToEdgeKm(geometry: PolygonalGeometry, p: LatLon): number {
  const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best = Number.POSITIVE_INFINITY;
  for (const poly of polys)
    for (const ring of poly as [number, number][][])
      ring.forEach(([lon, lat], i) => {
        const next = ring[i + 1] ?? ring[0]!;
        best = Math.min(best, distanceToSegmentKm(p, { lat, lon }, { lat: next[1], lon: next[0] }));
      });
  return best;
}

/** So near to a warning's line a place is in it: exactly on the line, rounding decides which side it falls on, and the weather service counts it in. */
const ON_LINE_KM = 0.005;
/** Whether a warning's outline holds the place, its line included. */
export const outlineHolds = (g: PolygonalGeometry | null | undefined, p: LatLon): boolean => !!g && distanceToGeometryKm(g, p) <= ON_LINE_KM;

/** Whether one of two outlines has a corner in the other, or within a km of it: so do any two versions of one warning, which only ever gets smaller. */
export const outlinesTouch = (a: PolygonalGeometry, b: PolygonalGeometry): boolean =>
  [[a, b] as const, [b, a] as const].some(([from, to]) =>
    (from.coordinates.flat(from.type === "Polygon" ? 1 : 2) as [number, number][]).some(([lon, lat]) => distanceToGeometryKm(to, { lat, lon }) < 1),
  );

/** Web-Mercator Y (unitless, radians) for a latitude, and its inverse. */
export const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + toRad(lat) / 2));
export const latFromMercatorY = (y: number) => toDeg(2 * Math.atan(Math.exp(y)) - Math.PI / 2);

export interface BBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

const WORDS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;
/** The nearest of the eight directions, as a word (English; the caller translates). */
export const compassWord = (deg: number) => WORDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
