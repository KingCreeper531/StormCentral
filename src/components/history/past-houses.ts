import { addProtocol, type VectorTileSource } from "maplibre-gl";
import { useEffect } from "react";
import { HOUSES_SOURCE } from "@/lib/own-map/style";
import { rateHouses, type Shape } from "@/lib/past-tornadoes/houses";
import { mapAlive, useMapContext } from "../map/map-view";
import { loadOwnMap } from "../map/own-map-code";

const SCHEME = "past-houses";
/** Whose houses are asked for: MapLibre keeps what it cut out of a tile by its address, so every set has one of its own. */
const sets = new Map<string, { shown: readonly Shape[]; least: number }>();
/** Those a tile was asked for of. */
const asked = new Set<string>();
/** The first zoom with houses. */
const HOUSES_FROM = 14;
let count = 0;
let started = false;

function start() {
  if (started) return;
  started = true;
  addProtocol(SCHEME, async ({ url }, abort) => {
    const [set, z, x, y] = url.slice(`${SCHEME}://`.length).split("/");
    asked.add(set!);
    const tile = await (await loadOwnMap()).ownTile(`own-map://houses/${z}/${x}/${y}`, abort.signal);
    const of = sets.get(set!);
    if (!of) return { data: tile };
    return { data: rateHouses(new Uint8Array(tile), [Number(z), Number(x), Number(y)], of.shown, of.least).slice().buffer };
  });
}

/** While mounted, our own map's houses say what rating the ground under them has (lib/past-tornadoes/houses). Where the map is CARTO's, all stay gray. */
export function RatedHouses({ shown, least }: { shown: readonly Shape[]; /** Fewer houses on a shape stay gray. */ least: number }) {
  const { map, baseLayers } = useMapContext();
  useEffect(() => {
    const source = mapAlive(map) ? map.getSource<VectorTileSource>(HOUSES_SOURCE) : undefined;
    const before = source?.tiles;
    if (!map || !before) return;
    start();
    const mine: string[] = [];
    const put = (tiles: string[]) => {
      if (!mapAlive(map)) return;
      map.getSource<VectorTileSource>(HOUSES_SOURCE)?.setTiles(tiles);
      map.triggerRepaint();
    };
    const rate = () => {
      const set = String(++count);
      mine.push(set);
      sets.set(set, { shown, least });
      put([`${SCHEME}://${set}/{z}/{x}/{y}`]);
    };
    rate();
    // While houses are on their way MapLibre doesn't take a new address for them: once they're there, again.
    const look = () => {
      if (map.getZoom() < HOUSES_FROM || asked.has(mine.at(-1)!) || mine.length > 4) return;
      rate();
    };
    map.on("idle", look);
    return () => {
      map.off("idle", look);
      for (const set of mine) {
        sets.delete(set);
        asked.delete(set);
      }
      put(before[0]?.startsWith(SCHEME) ? ["own-map://houses/{z}/{x}/{y}"] : before);
    };
  }, [map, baseLayers, shown, least]);
  return null;
}
