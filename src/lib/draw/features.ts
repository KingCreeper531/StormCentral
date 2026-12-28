/** The drawing as features of the map: only where something is drawn, while the shapes themselves load with every page that has them stored. */
import type { Feature, FeatureCollection } from "geojson";
import { destination, haversineKm, mercatorY } from "../geo";
import type { LonLat, Shape } from "./shapes";

/** A circle as a ring through its edge point, `n` segments. */
export function circleRing(center: LonLat, edge: LonLat, n = 64): LonLat[] {
  const c = { lat: center[1], lon: center[0] };
  const km = haversineKm(c, { lat: edge[1], lon: edge[0] });
  const ring: LonLat[] = [];
  for (let i = 0; i <= n; i++) {
    const p = destination(c, (i / n) * 360, km);
    ring.push([p.lon, p.lat]);
  }
  return ring;
}

/** The direction from a to b as it looks on the (north-up, Web Mercator) map, degrees clockwise from up. */
export function screenBearing(a: LonLat, b: LonLat): number {
  const dx = ((b[0] - a[0]) * Math.PI) / 180;
  const dy = mercatorY(b[1]) - mercatorY(a[1]);
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Map features for the drawing layers: lines (with casing), arrowheads and labels. */
export function shapesToGeoJSON(shapes: readonly Shape[]): FeatureCollection {
  const features: Feature[] = [];
  for (const s of shapes) {
    const props = { id: s.id, color: s.color, width: s.width };
    if (s.kind === "text") {
      if (s.points[0] && s.text) features.push({ type: "Feature", geometry: { type: "Point", coordinates: s.points[0] }, properties: { ...props, kind: "text", text: s.text } });
      continue;
    }
    const line = s.kind === "circle" && s.points.length >= 2 ? circleRing(s.points[0]!, s.points[1]!) : s.points;
    if (line.length < 2) continue;
    features.push({ type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: { ...props, kind: "line" } });
    if (s.kind === "arrow") {
      const a = line.at(-2)!;
      const b = line.at(-1)!;
      features.push({ type: "Feature", geometry: { type: "Point", coordinates: b }, properties: { ...props, kind: "head", bearing: screenBearing(a, b) } });
    }
  }
  return { type: "FeatureCollection", features };
}
