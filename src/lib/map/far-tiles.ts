/**
 * Coarser tiles toward the horizon for what the map draws itself (streets, warnings, signs). Tilted down to 70 degrees
 * MapLibre takes 54 % more of those than at 60.5, most of them a finger's width of ground; with this about as many. How
 * it picks a tile's zoom is written at its setSourceTileLodParams. The radar and photos stay as they are: rain far off
 * is to have its own colors. So do the houses, or a city's skyline would be missing.
 */
import type { Map as MlMap, Source } from "maplibre-gl";
import { HOUSES_SOURCE } from "../own-map/style";
import { MAX_PITCH } from "./style";

type ZoomOf = NonNullable<Source["calculateTileZoom"]>;
/** Zoom levels between the near edge and the horizon: MapLibre's own number, streets, and the shapes and signs of our own. */
const LEVELS = { own: 9.314, vector: 14, geojson: 17 } as const;
/** MapLibre's own: so many times the tiles of a flat map at most. */
const RATIO = 3;

/** Holds for sources that come later too. Returns the way back. */
export function fewerFarTiles(map: MlMap): () => void {
  const sources = () => Object.keys(map.style?.tileManagers ?? {}).map((id) => [id, map.getSource(id)] as const);
  const any = sources()[0];
  if (!any?.[1]) return () => {};
  const [id, one] = any;
  const before = one.calculateTileZoom;
  const by = (levels: number): ZoomOf => (map.setSourceTileLodParams(levels, RATIO, id), one.calculateTileZoom!);
  const near = by(LEVELS.own);
  const only = Math.cos(((MAX_PITCH + 0.1) * Math.PI) / 180);
  const past = (far: ZoomOf): ZoomOf => (zoom, along, up, toMiddle, fov) => (up / toMiddle < only ? far : near)(zoom, along, up, toMiddle, fov);
  const ways = { vector: past(by(LEVELS.vector)), geojson: past(by(LEVELS.geojson)) };
  one.calculateTileZoom = before;
  const set = new Set<Source>();
  const look = () => {
    for (const [id, source] of sources()) {
      if (!source || set.has(source) || id === HOUSES_SOURCE || !(source.type === "vector" || source.type === "geojson")) continue;
      source.calculateTileZoom = ways[source.type];
      set.add(source);
    }
  };
  look();
  map.on("styledata", look);
  return () => {
    map.off("styledata", look);
    for (const source of set) delete source.calculateTileZoom;
    map.triggerRepaint();
  };
}
