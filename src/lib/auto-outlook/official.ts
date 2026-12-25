/** Which official products are about the same place as an automatic area: those come first. */
import type { OutlookFeature, WeatherAlert } from "../api/types";
import type { PolygonalGeometry } from "../geo";
import { holds, partsOf, shapeOf, spreadOver } from "./shapes";
import type { AutoArea } from "./types";

const ABOUT = /^(Mesoscale Discussion|Tornado Watch|Severe Thunderstorm Watch|Tornado Warning|Severe Thunderstorm Warning)$/;

/** Whether two shapes share ground: a corner of one lies in the other. Enough for shapes with many corners. */
export function overlap(area: AutoArea, g: PolygonalGeometry): boolean {
  const own = partsOf(shapeOf(area));
  const [west, south, east, north] = own[0]!.box;
  // Most of the country's products are nowhere near: their boxes settle it.
  const near = partsOf(g).filter(({ box }) => box[0] <= east && box[2] >= west && box[1] <= north && box[3] >= south);
  if (!near.length) return false;
  return area.ring.some(([lon, lat]) => holds(near, lon, lat)) || near.some((p) => p.edge.some(([lon, lat]) => holds(own, lon!, lat!)));
}

/** What's official for any of these outlines: warnings first, then watches, then discussions; each product once. */
export function officialFor(areas: readonly AutoArea[], alerts: readonly WeatherAlert[]): WeatherAlert[] {
  const seen = new Set<string>();
  return alerts
    .filter((a) => a.source !== "spotter" && a.geometry && ABOUT.test(a.event) && areas.some((area) => overlap(area, a.geometry!)) && !seen.has(a.id) && seen.add(a.id))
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

/** Whether a warning or a watch is among them. */
export const inForce = (official: readonly WeatherAlert[]) => official.some((a) => /Watch$|Warning$/.test(a.event));

/** What the Storm Prediction Center's outlook for today has for an area, on points spread over it. */
export function spcRisk(area: AutoArea, features: readonly OutlookFeature[]): SpcRisk {
  // "General thunderstorms" is rank 1: no severe risk.
  const severe = features.filter((f) => !f.properties.significant && f.properties.rank >= 2);
  const points = spreadOver(area, 14);
  let inRisk = 0;
  let best: OutlookFeature | null = null;
  for (const p of points) {
    let any = false;
    for (const f of severe) {
      if (!holds(partsOf(f.geometry), p.lon, p.lat)) continue;
      any = true;
      if (!best || f.properties.rank > best.properties.rank) best = f;
    }
    if (any) inRisk++;
  }
  return { name: best?.properties.name ?? null, level: best ? best.properties.rank - 1 : 0, share: points.length ? inRisk / points.length : 0 };
}
