import type { Map as MlMap } from "maplibre-gl";
import type { LatLon } from "@/lib/geo";
import type { Rect } from "@/lib/map-labels";
import type { StormMark } from "@/lib/map-marks";
import { groupCount } from "@/lib/map-reports";
import { tvsSpots, type TvsDetection, type TvsSpot } from "@/lib/tvs-marks";
import { isSmallMap } from "./mark-dom";
import type { TvsLook } from "./mark-images";

/** The place marker's disc, its dark edge included. */
export const placeRadius = (map: MlMap) => (isSmallMap(map) ? 9.25 : 10.25);

/** The diamond of tornado debris from its middle to a corner, its lines included, and its word under it (pro/tds-layer). */
export const DEBRIS = { r: 13, word: { w: 56, h: 16 } } as const;

/** The names written over the map, in its own pixels. */
function namesOn(map: MlMap): Rect[] {
  const container = map.getContainer();
  const base = container.getBoundingClientRect();
  return [...container.querySelectorAll("[data-map-name]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
  });
}

/** How the triangle of a spot looks. */
export const tvsLook = (s: TvsSpot): TvsLook => ({ tvs: s.tvs, count: groupCount(s.ids.length), side: s.badge, small: s.small });

/**
 * Where the rotation triangles stand on the map as it is now. The layer that draws them and the arrows' labels, which
 * keep off them, both ask here, so they always agree.
 */
export function tvsOnMap(map: MlMap, o: { detections: readonly TvsDetection[]; marks: readonly Pick<StormMark, "cell">[]; place: LatLon | null; debris?: readonly LatLon[] }): TvsSpot[] {
  if (!o.detections.length) return [];
  const arrows = new Set(o.marks.map((m) => m.cell));
  const project = (p: LatLon) => {
    const { x, y } = map.project([p.lon, p.lat]);
    return { x, y };
  };
  const debris = (o.debris ?? []).map(project);
  return tvsSpots(
    o.detections.map((d) => ({ ...d, arrow: arrows.has(d.id), at: project(d) })),
    {
      discs: [...(o.place ? [{ at: project(o.place), r: placeRadius(map) }] : []), ...debris.map((at) => ({ at, r: DEBRIS.r }))],
      rects: [...namesOn(map), ...debris.map(({ x, y }) => ({ x: x - DEBRIS.word.w / 2, y: y + DEBRIS.r, ...DEBRIS.word }))],
    },
  );
}
