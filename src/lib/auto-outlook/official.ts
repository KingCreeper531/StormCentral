/** Which official products are about the same place as an automatic area: those come first. */
import type { OutlookFeature, WeatherAlert } from "../api/types";
import { geometryContains, pointInRing, type PolygonalGeometry } from "../geo";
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

export interface SpcRisk {
  /** The highest level that reaches into the area; null without any severe risk there. */
  name: string | null;
  /** 1 (marginal) to 5 (high); 0 without. */
  level: number;
  /** Share of the area with a severe risk of any level. */
  share: number;
}

/** What the Storm Prediction Center's outlook for today has for an area, on points spread over it. */
export function spcRisk(area: AutoArea, features: readonly OutlookFeature[]): SpcRisk {
  const lons = area.ring.map((p) => p[0]);
  const lats = area.ring.map((p) => p[1]);
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const STEPS = 24;
  // "General thunderstorms" is rank 1: no severe risk.
  const severe = features.filter((f) => !f.properties.significant && f.properties.rank >= 2);
  let points = 0;
  let inRisk = 0;
  let best: OutlookFeature | null = null;
  for (let i = 0; i < STEPS * STEPS; i++) {
    const p = { lon: west + ((east - west) * ((i % STEPS) + 0.5)) / STEPS, lat: south + ((north - south) * (Math.floor(i / STEPS) + 0.5)) / STEPS };
    if (!pointInRing(p.lon, p.lat, area.ring)) continue;
    points++;
    let any = false;
    for (const f of severe) {
      if (!geometryContains(f.geometry, p)) continue;
      any = true;
      if (!best || f.properties.rank > best.properties.rank) best = f;
    }
    if (any) inRisk++;
  }
  return { name: best?.properties.name ?? null, level: best ? best.properties.rank - 1 : 0, share: points ? inRisk / points : 0 };
}
