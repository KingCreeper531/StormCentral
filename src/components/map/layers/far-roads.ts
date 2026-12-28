import type { ExpressionSpecification, Map as MlMap, MapSourceDataEvent } from "maplibre-gl";
import { PAINTS, type Ink } from "@/lib/map/street-lines";
import { mapAlive } from "../map-context";

const FREEWAYS = "street-highway-line";
/** Between these zooms, where otherwise only freeways are drawn over the radar; past it the streets come. */
const FROM = 8;
const TO = 11.5;
const strength = (n: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], FROM, 0.2 * n, 8.4, n, 10.5, n, TO, 0];

/** No freeway for so long, before they come: along a freeway's edge they came and went with every move. */
const CALM_MS = 1000;
/** Once there, they stay while a freeway is only in this outermost part of the view, for the same reason. */
const RIM = 0.15;

/** Shows the main roads over the radar where no freeway is in view, asked when the map comes to rest; with a freeway well in it they go at once. Returns how to stop. */
export function mainRoadsWhereNoFreeway(map: MlMap, source: string, ink: Ink): () => void {
  let shown = false;
  /** Since when there's none. */
  let since: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    if (!mapAlive(map) || !map.getLayer(FREEWAYS) || !map.getLayer("street-far-line")) return;
    const zoom = map.getZoom();
    const due = zoom >= FROM && zoom < TO;
    // While tiles are on their way there may be a freeway in one.
    if (due && !map.isSourceLoaded(source)) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const rim = shown ? RIM : 0;
    const view: [[number, number], [number, number]] = [[w * rim, h * rim], [w * (1 - rim), h * (1 - rim)]];
    const show = due && !map.queryRenderedFeatures(view, { layers: [FREEWAYS] }).length;
    since = show ? (since ?? performance.now()) : undefined;
    const left = since === undefined ? 0 : since + CALM_MS - performance.now();
    clearTimeout(timer);
    // Still moving then, the end of the move asks again.
    if (show && !shown && left > 0) return void (timer = setTimeout(() => map.isMoving() || look(), left));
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
    clearTimeout(timer);
    map.off("moveend", look);
    map.off("sourcedata", came);
  };
}
