import { addProtocol, type Map as MlMap, type StyleSpecification, type VectorTileSource } from "maplibre-gl";
import { withBasemapKey } from "@/lib/map/basemap-key";
import { basemapUrl } from "@/lib/map/style";
import { HOUSES_SOURCE, MAP_SOURCE, OSM_CREDIT } from "@/lib/own-map/style";
import { OWN_MAP_URL, ownMapAsked } from "@/lib/own-map/switch";
import { OwnTiles, type What } from "@/lib/own-map/tiles";
import { useMapStyleStore } from "@/store/map-style-store";

export { ownStyle } from "@/lib/own-map/style";

const SCHEME = "own-map";
const NOTE = "stormcentral:own-map-month";
const SHELF = "own-map-v1";
/** Pieces kept on the device, a few KB each. */
const SHELF_MAX = 1500;
const CARTO_CREDIT = '<a href="https://carto.com/attributions" target="_blank">© CARTO</a>';

const KEY = process.env.NEXT_PUBLIC_CARTO_KEY;

/** Which tiles have come so far: CARTO's need its credit, and with none at all there's no map. */
let cartoUsed = false;
let someCame = false;
let failures = 0;
const watching = new Set<() => void>();
const tell = () => watching.forEach((f) => f());

/** CARTO's address for its tiles is in its own styles. */
async function cartoTiles(signal: AbortSignal): Promise<string> {
  const res = await fetch(withBasemapKey(basemapUrl("dark"), KEY), { signal });
  if (!res.ok) throw new Error(`${res.status} for CARTO's style`);
  const { sources } = (await res.json()) as StyleSpecification;
  const url = Object.values(sources).flatMap((s) => (s.type === "vector" ? (s.tiles ?? []) : []))[0];
  if (!url) throw new Error("No tiles in CARTO's style");
  return withBasemapKey(url, KEY);
}

const shelf = () => {
  if (typeof caches === "undefined") return undefined;
  let puts = 0;
  const open = () => caches.open(SHELF);
  const at = (key: string) => `${OWN_MAP_URL}/${key}`;
  const trim = async () => {
    const cache = await open();
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - SHELF_MAX))) await cache.delete(k);
  };
  return {
    get: async (key: string) => (await (await open()).match(at(key)))?.arrayBuffer() ?? null,
    put: (key: string, data: ArrayBuffer) => {
      // A full disk or a private window: then it's fetched again.
      void open()
        .then((c) => c.put(at(key), new Response(data.slice(0))))
        .then(() => (puts++ % 200 === 0 ? trim() : undefined))
        .catch(() => {});
    },
  };
};

let tiles: OwnTiles | null = null;

/** A tile that is asked for, or came a moment ago, and how many still want it. */
interface Asked {
  answer: Promise<ArrayBuffer>;
  stop: AbortController;
  wanted: number;
}
const asked = new Map<string, Asked>();
/** The map asks for what the picture has just had, or the other way round. */
const SHARED_MS = 10_000;

function ask(own: OwnTiles, url: string): Asked {
  const [what, z, x, y] = url.slice(`${SCHEME}://`.length).split("/");
  const stop = new AbortController();
  const drop = () => asked.get(url) === tile && asked.delete(url);
  const answer = own.get(what!.split("-")[0] as What, Number(z), Number(x), Number(y), stop.signal).then(
    ({ data, from }) => {
      someCame = true;
      if (from === "carto" && !cartoUsed) {
        cartoUsed = true;
        tell();
      }
      setTimeout(drop, SHARED_MS);
      return data;
    },
    (err: unknown) => {
      drop();
      if (!stop.signal.aborted && !someCame && ++failures === 4) tell();
      throw err;
    },
  );
  answer.catch(() => {}); // maybe nobody wants it anymore
  const tile: Asked = { answer, stop, wanted: 0 };
  return tile;
}

/** A tile of our own map ("own-map://map/6/14/25"), for the map and for the picture that stands in for it (./opening-picture). Asked for once for both. */
export async function ownTile(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  if (!tiles) throw new Error("Our own map hasn't been started");
  signal.throwIfAborted();
  let tile = asked.get(url);
  if (!tile) asked.set(url, (tile = ask(tiles, url)));
  const { answer, stop } = tile;
  tile.wanted++;
  const mine = tile;
  let leave = () => {};
  const left = new Promise<never>((_, no) => {
    leave = () => {
      if (!--mine.wanted) {
        stop.abort();
        if (asked.get(url) === mine) asked.delete(url);
      }
      no(new DOMException("Not needed anymore", "AbortError"));
    };
  });
  signal.addEventListener("abort", leave, { once: true });
  try {
    // A copy: MapLibre hands its own over to a worker, and it's gone here then.
    return (await Promise.race([answer, left])).slice(0);
  } finally {
    signal.removeEventListener("abort", leave);
  }
}

/** Our own map's tiles for MapLibre (lib/own-map/tiles). Asks which month is in use right away, while the page still loads the map itself. */
export function startOwnMap() {
  if (tiles) return;
  tiles = new OwnTiles({
    base: OWN_MAP_URL,
    carto: cartoTiles,
    fetch: (url, init) => fetch(url, init),
    shelf: shelf(),
    // Its houses have heights where CARTO's mostly don't. Without them CARTO's comes quicker abroad.
    abroad: () => useMapStyleStore.getState().style.buildings3d || ownMapAsked(),
    note: {
      read: () => localStorage.getItem(NOTE),
      write: (text) => {
        try {
          localStorage.setItem(NOTE, text);
        } catch {
          // Full or blocked: it's asked for again next time.
        }
      },
    },
  });
  void tiles.month();
  addProtocol(SCHEME, async ({ url }, abort) => ({ data: await ownTile(url, abort.signal) }));
}

/** How often houses were given a new address. */
let addresses = 0;
/**
 * 3D buildings were switched on: where the houses on the map were left to CARTO, ours take their place. Under an address
 * they never had, because MapLibre keeps what it cut out of a tile by its address and would show CARTO's again.
 */
export function ownHousesAbroad(map: MlMap) {
  if (tiles?.leftToCarto) map.getSource<VectorTileSource>(HOUSES_SOURCE)?.setTiles([`${SCHEME}://houses-${++addresses}/{z}/{x}/{y}`]);
}

/** One tile of the whole world: true when there's a map to be had again. */
export async function ownMapThere(signal: AbortSignal): Promise<boolean> {
  return !!tiles && tiles.get("map", 0, 0, 0, signal).then(
    () => (someCame = true),
    () => false,
  );
}

/** On the way in between these zooms, what comes next is in a file of its own: the streets from zoom 11, the houses from 14. */
const AHEAD: readonly [from: number, to: number, what: What][] = [[10.05, 11, "map"], [13.05, 14, "houses"]];

/** Names CARTO on this map once one of its tiles is on a map. `none` runs when neither its tiles nor ours come. */
export function watchOwnMap(map: MlMap, none: () => void): () => void {
  const look = () => {
    if (!someCame && failures >= 4) return none();
    const source = map.getSource(MAP_SOURCE);
    if (!cartoUsed || !source) return;
    source.attribution = `${OSM_CREDIT} ${CARTO_CREDIT}`;
    // What makes MapLibre's credits read their sources again.
    map.fire("sourcedata", { dataType: "source", sourceDataType: "metadata" });
  };
  watching.add(look);
  map.on("style.load", look);
  let zoom = Infinity;
  const zoomed = () => {
    const was = zoom;
    zoom = map.getZoom();
    if (zoom <= was) return;
    const what = AHEAD.find(([from, to]) => zoom > from && zoom < to)?.[2];
    if (what) void tiles?.ahead(what, map.getCenter().lat, map.getCenter().lng);
  };
  map.on("zoom", zoomed);
  return () => {
    map.off("zoom", zoomed);
    watching.delete(look);
    map.off("style.load", look);
  };
}
