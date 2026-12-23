import type { Map as MlMap } from "maplibre-gl";
import type { Point } from "@/lib/broadcast/map-layout";
import type { PolygonalGeometry } from "@/lib/geo";

/** An area's outline (the longest one, for one in several pieces) in the picture's own pixels, `k` of the window's to one of them. */
export function outlineOn(map: MlMap, area: PolygonalGeometry, k: number): Point[] {
  const rings = area.type === "Polygon" ? [area.coordinates[0] ?? []] : area.coordinates.map((p) => p[0] ?? []);
  const ring = rings.reduce((a, b) => (b.length > a.length ? b : a), [] as number[][]);
  return ring.map((c) => {
    const p = map.project(c as [number, number]);
    return [p.x / k, p.y / k];
  });
}
