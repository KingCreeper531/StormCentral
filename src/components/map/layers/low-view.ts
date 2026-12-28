import type { Map as MlMap } from "maplibre-gl";

/** So many times wider than in the middle of the map a mark's room is looked for, in a view with sky in it. What's found is measured exactly after that, so too much costs only a little time. */
const WIDE = 16;

interface Tile {
  queryRenderedFeatures: (...a: unknown[]) => unknown;
}
interface Tiles {
  tilesIn: (points: unknown, times: number, ...a: unknown[]) => { tile: Tile }[];
}
const done = new WeakSet<object>();

/**
 * Taps in a view so low that there's sky in the map's corner. MapLibre takes how much smaller things are far off from its
 * top left corner; from above the horizon that comes out below zero, and then it finds no area, line or circle anywhere on
 * the map (6.23.1: maxPitchScaleFactor). Every tap on a warning did nothing. A useless number is put right here, any other
 * is left alone. Where an update of MapLibre has renamed the parts, the map does it its own way (low-view.test.ts looks at
 * them; so says a tap in the browser).
 */
export function tapsInLowView(map: MlMap) {
  const managers = (map.style as unknown as { tileManagers?: Record<string, Tiles> }).tileManagers;
  const first = managers && Object.values(managers)[0];
  const proto = first && (Object.getPrototypeOf(first) as Tiles);
  if (!proto || typeof proto.tilesIn !== "function" || done.has(proto)) return;
  done.add(proto);
  const right = (times: unknown) => (typeof times === "number" && !(times > 0) ? WIDE : times);
  const { tilesIn } = proto;
  proto.tilesIn = function (points, times, ...rest) {
    const found = tilesIn.call(this, points, right(times) as number, ...rest);
    // Each tile is asked with the same number right after this.
    const tile = found[0] && (Object.getPrototypeOf(found[0].tile) as Tile);
    if (tile && typeof tile.queryRenderedFeatures === "function" && !done.has(tile)) {
      done.add(tile);
      const { queryRenderedFeatures: ask } = tile;
      tile.queryRenderedFeatures = function (...a) {
        a[TIMES] = right(a[TIMES]);
        return ask.apply(this, a);
      };
    }
    return found;
  };
}
/** Which of a tile's values that number is. */
export const TIMES = 9;
