/** Which official products are about the same place as an automatic area: those come first. */
import type { WeatherAlert } from "../api/types";
import { geometryContains, type PolygonalGeometry } from "../geo";
import type { AutoArea } from "./types";

const ABOUT = /^(Mesoscale Discussion|Tornado Watch|Severe Thunderstorm Watch|Tornado Warning|Severe Thunderstorm Warning)$/;
const pointsOf = (g: PolygonalGeometry) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap((rings) => rings[0] ?? []);

/** Whether two shapes share ground: a corner of one lies in the other. Enough for shapes with many corners. */
export function overlap(area: AutoArea, g: PolygonalGeometry): boolean {
  const own: PolygonalGeometry = { type: "Polygon", coordinates: [area.ring] };
  return pointsOf(g).some(([lon, lat]) => geometryContains(own, { lat: lat!, lon: lon! })) || area.ring.some(([lon, lat]) => geometryContains(g, { lat, lon }));
}

/** Warnings first, then watches, then discussions; each product once. */
export function officialFor(area: AutoArea, alerts: readonly WeatherAlert[]): WeatherAlert[] {
  const seen = new Set<string>();
  return alerts
    .filter((a) => a.source !== "spotter" && a.geometry && ABOUT.test(a.event) && overlap(area, a.geometry) && !seen.has(a.id) && seen.add(a.id))
    .sort((a, b) => b.rank - a.rank);
}
