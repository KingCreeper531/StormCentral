/** What of MapLibre's map and its tiles this needs. */
interface TileLike {
  tileID: { canonical: { z: number; x: number; y: number } };
}
interface TilesLike {
  getSource?(): { tileSize?: number };
  _maxTileCacheSize?: number | null;
  _outOfViewCache?: { filter?(keep: (tile: TileLike) => boolean): void; setMaxSize?(most: number): void };
}
interface MapLike {
  getBounds?(): { getWest(): number; getEast(): number; getNorth(): number; getSouth(): number } | undefined;
  getZoom?(): number;
  transform?: { width?: number; height?: number };
  style?: { tileManagers?: Record<string, TilesLike> };
  painter?: { _tileTextures?: Record<string, { destroy(): void }[]> };
}

/** On MapLibre's square world, from 0 to 1. */
const across = (lon: number) => (lon + 180) / 360;
const down = (lat: number) => {
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

/** So many screens full of tiles a frame keeps of what has left the view. MapLibre alone keeps five. */
const SCREENS = 2;
/** And of each size so many empty textures, for the next tiles. MapLibre alone keeps 50: those of the tiles that go here would stay on the graphics card all the same. */
const SPARE = 6;

/** What a map showed when it was at rest, on that world. */
export interface View {
  zoom: number;
  west: number;
  east: number;
  north: number;
  south: number;
}

export function viewOf(on: unknown): View | null {
  const map = on as MapLike;
  const b = map.getBounds?.();
  const zoom = map.getZoom?.();
  return b && zoom !== undefined ? { zoom, west: across(b.getWest()), east: across(b.getEast()), north: down(b.getNorth()), south: down(b.getSouth()) } : null;
}

/** Whether something lies in the view or up to a screen away from it. */
const near = ({ west, east, north, south }: View, x0: number, x1: number, y0: number, y1: number) => {
  const [w, h] = [east - west, south - north];
  if (y1 <= north - h || y0 >= south + h) return false;
  // The view may lie beyond the date line.
  return [-1, 0, 1].some((k) => x1 + k > west - w && x0 + k < east + w);
};

/** The place somebody was at before this one: the last view that's elsewhere, or a closer one than this look at a whole region. */
export const placeBefore = (seen: readonly View[], now: View): View | undefined =>
  seen.findLast((v) => v.zoom > now.zoom + 1.5 || (v.zoom > now.zoom - 1.5 && !near(now, v.west, v.east, v.north, v.south)));

/**
 * MapLibre keeps the tiles that have left the view, for somebody who goes back, and does it for each source by itself.
 * A loop is some twenty sources: after two other towns they held 168 of those towns' radar tiles, 120 MB on the graphics
 * card, more than the map on screen. The sources in `frames` keep what lies up to a screen away from one of `places`,
 * where the map is and where it was before: a movement back, or going to and fro between home and a storm, finds all of
 * its loop there. (Without, that took a slow phone 6 seconds instead of one.) The rest goes, and comes from the browser's
 * own store when somebody goes back. `anywhere`: these keep what they have, so that the picture on screen is there at
 * once in an older place too.
 */
export function letGoFar(on: unknown, frames: readonly { source: string; anywhere: boolean }[], places: readonly View[]): void {
  if (!places.length) return;
  const map = on as MapLike;
  for (const { source, anywhere } of frames) {
    const tiles = map.style?.tileManagers?.[source];
    const left = tiles?._outOfViewCache;
    if (!tiles || typeof left?.filter !== "function" || typeof left.setMaxSize !== "function") continue;
    const size = tiles.getSource?.().tileSize ?? 256;
    const { width, height } = map.transform ?? {};
    if (width && height) {
      const most = SCREENS * (Math.ceil(width / size) + 1) * (Math.ceil(height / size) + 1);
      // The first holds from the next movement on: MapLibre sets the size anew with each.
      tiles._maxTileCacheSize = most;
      left.setMaxSize(most);
    }
    if (anywhere) continue;
    left.filter(({ tileID: { canonical: { z, x, y } } }) => {
      const n = 2 ** z;
      // Much finer ones than the view's would be many. (A tile of 512 px is a zoom level coarser than one of 256.)
      return places.some((v) => z <= v.zoom + 2 && near(v, x / n, (x + 1) / n, y / n, (y + 1) / n));
    });
  }
  for (const spare of Object.values(map.painter?._tileTextures ?? {})) for (const texture of spare.splice(SPARE)) texture.destroy();
}

/** This long after a movement they go: the next gesture mostly follows at once, and often goes back. */
const AFTER_MS = 2_000;
/** So many views are remembered, to find the place before among them. */
const SEEN = 8;

/**
 * Does that after each movement of the map, for the frames there are by then (oldest first; null: the loop is gone, and
 * this ends with it).
 */
export function watchFar(map: { on(type: string, f: () => void): unknown; off(type: string, f: () => void): unknown }, frames: () => { id: string; forecast?: boolean; shown: boolean }[] | null): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seen: View[] = [];
  const moves = () => clearTimeout(timer);
  const stands = () => {
    moves();
    if (!frames()) return void (map.off("movestart", moves), map.off("moveend", stands));
    timer = setTimeout(() => {
      const all = frames();
      const now = all && viewOf(map);
      if (!now) return;
      const before = placeBefore(seen, now);
      seen = [...seen.slice(1 - SEEN), now];
      const newest = all.findLast((f) => !f.forecast);
      if (all.length) letGoFar(map, all.map((f) => ({ source: f.id, anywhere: f.shown || f === newest })), before ? [now, before] : [now]);
    }, AFTER_MS);
  };
  map.on("movestart", moves);
  map.on("moveend", stands);
  // Where it opened is a place too.
  stands();
}
