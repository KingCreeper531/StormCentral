/** Which official products are about the same place as an automatic area: those come first. */
import type { OutlookFeature, WeatherAlert } from "../api/types";
import { geometryContains, pointInRing, type PolygonalGeometry } from "../geo";
import type { AutoArea } from "./types";

const ABOUT = /^(Mesoscale Discussion|Tornado Watch|Severe Thunderstorm Watch|Tornado Warning|Severe Thunderstorm Warning)$/;

type Box = [west: number, south: number, east: number, north: number];
interface Part {
  box: Box;
  shape: PolygonalGeometry;
  edge: number[][];
}
/** A shape's parts with the box around each, worked out once: a county map of a watch has tens of thousands of corners. */
const known = new WeakMap<object, Part[]>();
function partsOf(g: PolygonalGeometry): Part[] {
  let parts = known.get(g);
  if (!parts) {
    parts = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((rings) => {
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
      const edge = rings[0] ?? [];
      for (const [lon, lat] of edge) {
        if (lon! < box[0]) box[0] = lon!;
        if (lat! < box[1]) box[1] = lat!;
        if (lon! > box[2]) box[2] = lon!;
        if (lat! > box[3]) box[3] = lat!;
      }
      return { box, edge, shape: { type: "Polygon", coordinates: rings } as PolygonalGeometry };
    });
    known.set(g, parts);
  }
  return parts;
}
const within = ([west, south, east, north]: Box, lon: number, lat: number) => lon >= west && lon <= east && lat >= south && lat <= north;
const holds = (parts: Part[], lon: number, lat: number) => parts.some((p) => within(p.box, lon, lat) && geometryContains(p.shape, { lat, lon }));

const shapes = new WeakMap<object, PolygonalGeometry>();
const shapeOf = (area: AutoArea): PolygonalGeometry => {
  let g = shapes.get(area.ring);
  if (!g) shapes.set(area.ring, (g = { type: "Polygon", coordinates: [area.ring] }));
  return g;
};

/** Points spread over an area, `steps` each way across its box. */
function spreadOver(area: AutoArea, steps: number): { lon: number; lat: number }[] {
  const [west, south, east, north] = partsOf(shapeOf(area))[0]!.box;
  return Array.from({ length: steps * steps }, (_, i) => ({ lon: west + ((east - west) * ((i % steps) + 0.5)) / steps, lat: south + ((north - south) * (Math.floor(i / steps) + 0.5)) / steps })).filter((p) => pointInRing(p.lon, p.lat, area.ring));
}

/** Less than this of the old area in any new one, and it isn't the same any more. */
const SAME = 0.25;

/** The new outlook's area that covers most of an old one: every hourly file names its areas anew. Null when none covers a good part. */
export function successor(old: AutoArea, areas: readonly AutoArea[]): AutoArea | null {
  const points = spreadOver(old, 14);
  let best: AutoArea | null = null;
  let most = 0;
  for (const a of areas) {
    const parts = partsOf(shapeOf(a));
    const share = points.filter((p) => holds(parts, p.lon, p.lat)).length / (points.length || 1);
    if (share > most) [best, most] = [a, share];
  }
  return most >= SAME ? best : null;
}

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
