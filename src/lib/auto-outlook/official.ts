/** Which official products are about the same place as an automatic area: those come first. */
import { geometryContains, pointInRing, type PolygonalGeometry } from "../geo";
import type { AutoArea } from "./types";

type Box = [west: number, south: number, east: number, north: number];
interface Part {
  box: Box;
  shape: PolygonalGeometry;
  edge: number[][];
}
/** A shape's parts with the box around each, worked out once: a county map of a watch has tens of thousands of corners. */
const known = new WeakMap<object, Part[]>();
export function partsOf(g: PolygonalGeometry): Part[] {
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
export const holds = (parts: Part[], lon: number, lat: number) => parts.some((p) => within(p.box, lon, lat) && geometryContains(p.shape, { lat, lon }));

const shapes = new WeakMap<object, PolygonalGeometry>();
export const shapeOf = (area: AutoArea): PolygonalGeometry => {
  let g = shapes.get(area.ring);
  if (!g) shapes.set(area.ring, (g = { type: "Polygon", coordinates: [area.ring] }));
  return g;
};

/** Points spread over an area, `steps` each way across its box. */
export function spreadOver(area: AutoArea, steps: number): { lon: number; lat: number }[] {
  const [west, south, east, north] = partsOf(shapeOf(area))[0]!.box;
  return Array.from({ length: steps * steps }, (_, i) => ({ lon: west + ((east - west) * ((i % steps) + 0.5)) / steps, lat: south + ((north - south) * (Math.floor(i / steps) + 0.5)) / steps })).filter((p) => pointInRing(p.lon, p.lat, area.ring));
}

export interface SpcRisk {
  /** The highest level that reaches into the area; null without any severe risk there. */
  name: string | null;
  /** 1 (marginal) to 5 (high); 0 without. */
  level: number;
  /** Share of the area with a severe risk of any level. */
  share: number;
}
