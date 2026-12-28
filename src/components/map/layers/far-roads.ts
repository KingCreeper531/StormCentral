import type { ExpressionSpecification, Map as MlMap, MapSourceDataEvent } from "maplibre-gl";
import { PAINTS, type Ink } from "@/lib/map/street-lines";
import { mapAlive } from "../map-view";

const FREEWAYS = "street-highway-line";
/** Between these zooms, where otherwise only freeways are drawn over the radar; past it the streets come. */
const FROM = 8;
const TO = 11.5;
const strength = (n: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], FROM, 0.2 * n, 8.4, n, 10.5, n, TO, 0];

/** Shows the main roads over the radar where no freeway is in view, asked when the map comes to rest. Returns how to stop. */
export function mainRoadsWhereNoFreeway(map: MlMap, source: string, ink: Ink): () => void {
  let shown = false;
  const look = () => {
    if (!mapAlive(map) || !map.getLayer(FREEWAYS) || !map.getLayer("street-far-line")) return;
    const zoom = map.getZoom();
    const due = zoom >= FROM && zoom < TO;
    // While tiles are on their way there may be a freeway in one.
    if (due && !map.isSourceLoaded(source)) return;
    const show = due && !map.queryRenderedFeatures({ layers: [FREEWAYS] }).length;
    if (show === shown) return;
    shown = show;
    for (const part of ["edge", "line"] as const) map.setPaintProperty(`street-far-${part}`, "line-opacity", show ? strength(PAINTS[ink].main[part]) : 0);
  };
  const came = (e: MapSourceDataEvent) => {
    if (e.sourceId === source && e.isSourceLoaded && !map.isMoving()) look();
  };
  map.on("moveend", look);
  map.on("sourcedata", came);
  look();
  return () => {
    map.off("moveend", look);
    map.off("sourcedata", came);
  };
}
