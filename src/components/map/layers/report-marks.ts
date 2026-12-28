import type { MapGeoJSONFeature, MapLayerMouseEvent, Map as MlMap } from "maplibre-gl";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { LatLon } from "@/lib/geo";
import { stormArrow, type StormMark } from "@/lib/map-marks";
import { groupZoom, nextInGroup, TILE_ZOOM } from "@/lib/map-reports";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { mapAlive, useMapContext } from "../map-context";
import { REPORT_SRC_KIND } from "./report-style";
import { useLayerClick } from "./use-layer-click";
import { useMarkColors } from "./use-mark-colors";

/** What official reports and spotter posts have in common on the map: tiles, their labels, the selected ring, taps. */

/** The zoom reports are grouped for. It changes in half steps, when the map comes to rest. */
export function useGroupZoom(map: MlMap | null): number {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!mapAlive(map)) return () => {};
      map.on("zoomend", cb);
      return () => {
        if (mapAlive(map)) map.off("zoomend", cb);
      };
    },
    [map],
  );
  return useSyncExternalStore(subscribe, () => (mapAlive(map) ? Math.max(TILE_ZOOM, groupZoom(map.getZoom())) : TILE_ZOOM), () => TILE_ZOOM);
}

export const NO_STORMS: readonly StormMark[] = [];
/** The storms' arrows as lines on the ground, as long as the times they aim at. */
export const stormLines = (storms: readonly StormMark[], now: number): [LatLon, LatLon][] =>
  storms.map((m) => {
    const a = stormArrow(m, now, { kmPerPx: 0 });
    return [a.tail, a.head];
  });

const idsOf = (f: MapGeoJSONFeature): string[] => {
  try {
    const ids: unknown = JSON.parse(String(f.properties?.ids));
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};

/** What the mark under a tap stands for. They take taps a little outside themselves, so where two are close the nearer one gets it. */
export function nearestIds(e: MapLayerMouseEvent): string[] {
  let best: string[] = [];
  let near = Infinity;
  for (const f of e.features ?? []) {
    if (f.geometry.type !== "Point") continue;
    const p = e.target.project(f.geometry.coordinates as [number, number]);
    const d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
    const ids = idsOf(f);
    if (ids.length && d < near - 0.5) {
      near = d;
      best = ids;
    }
  }
  return best;
}

/** Words in the basemap's colours, the ring on the selected report, and what a tap opens. */
export function useReportMarks(prefix: string, clickable: string[], selectedId: string | null, onSelect: (id: string) => void) {
  const { map, dark, satellite } = useMapContext();
  const words = wordColors(mapLook({ dark, satellite }), useMarkColors());
  const { text, halo } = words;

  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(`${prefix}-tile`)) return;
    map.setPaintProperty(`${prefix}-tile`, "text-color", text);
    map.setPaintProperty(`${prefix}-tile`, "text-halo-color", halo);
  }, [map, prefix, text, halo]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    // The ids are JSON text in the feature, so a quoted id is found whole.
    const has = (kind: string) => ["all", ["==", ["get", "kind"], kind], ["in", JSON.stringify(selectedId ?? "\u0000"), ["get", "ids"]]];
    for (const [layer, kind] of [[`${prefix}-selected`, REPORT_SRC_KIND.tile], [`${prefix}-selected-far`, REPORT_SRC_KIND.one]] as const)
      if (map.getLayer(layer)) map.setFilter(layer, has(kind) as Parameters<typeof map.setFilter>[1]);
  }, [map, prefix, selectedId]);

  useLayerClick(clickable, (e) => {
    const id = nextInGroup(nearestIds(e), selectedId);
    if (id) onSelect(id);
  });
}
