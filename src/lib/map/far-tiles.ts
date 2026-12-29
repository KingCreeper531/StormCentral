/**
 * Coarser tiles toward the horizon for our own shapes and signs, some twenty sources. Tilted down to 70 degrees
 * MapLibre takes 54 % more of those than at 60.5, most of them a finger's width of ground; with this about as many. How
 * it picks a tile's zoom is written at its setSourceTileLodParams. The radar and photos stay as they are: rain far off
 * is to have its own colors. So do streets, names and houses: MapLibre leaves a layer out of tiles coarser than the zoom
 * it begins at, and half of the names and a city's skyline were missing. For the same reason no tile of ours gets coarser
 * than its own layers need.
 */
import type { Map as MlMap, Source } from "maplibre-gl";
import { MAX_PITCH } from "./style";

type ZoomOf = NonNullable<Source["calculateTileZoom"]>;
/** Zoom levels between the near edge and the horizon: MapLibre's own number, and ours. */
const LEVELS = { own: 9.314, far: 17 } as const;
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
  const far = by(LEVELS.far);
  one.calculateTileZoom = before;
  const only = Math.cos(((MAX_PITCH + 0.1) * Math.PI) / 180);
  /** Where the layers of each source begin. */
  let begins = new Map<string, number[]>();
  const wayOf = (id: string): ZoomOf => (zoom, along, up, toMiddle, fov) => {
    const usual = near(zoom, along, up, toMiddle, fov);
    if (up / toMiddle >= only) return usual;
    const here = map.getZoom();
    const least = Math.max(0, ...(begins.get(id) ?? []).filter((z) => z <= here));
    return Math.min(usual, Math.max(Math.floor(least), far(zoom, along, up, toMiddle, fov)));
  };
  const set = new Set<Source>();
  const look = () => {
    begins = new Map();
    for (const id of map.getLayersOrder()) {
      const l = map.getLayer(id);
      if (l?.source && l.minzoom) begins.set(l.source, [...(begins.get(l.source) ?? []), l.minzoom]);
    }
    for (const [id, source] of sources()) {
      if (source?.type !== "geojson" || set.has(source)) continue;
      source.calculateTileZoom = wayOf(id);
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
