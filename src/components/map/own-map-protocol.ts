import type { AddProtocolAction, Map as MlMap, StyleSpecification, VectorTileSource } from "maplibre-gl";
import { basemapUrl, withBasemapKey } from "@/lib/map/basemap-key";
import { forgetOnceRemoved } from "@/lib/map/forget-map";
import { HOUSES_SOURCE, MAP_SOURCE, NUMBERS_SOURCE, OSM_CREDIT } from "@/lib/own-map/style";
import { MONTH_KEY, OWN_MAP_URL, ownMapAsked } from "@/lib/own-map/switch";
import { OwnTiles, type What } from "@/lib/own-map/tiles";
import { weakLine } from "@/lib/weak-line";

export { ownStyle } from "@/lib/own-map/style";

export const SCHEME = "own-map";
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

/**
 * What was on a map when it went to sleep (hooks/use-map-asleep), for the one that takes its place: the connection may
 * be gone by then. Only the tiles in view, and only until they're on the new map.
 */
const kept = new Map<string, ArrayBuffer>();
const LAND = [MAP_SOURCE, HOUSES_SOURCE, NUMBERS_SOURCE];

function keepLand(map: MlMap) {
  // The very tiles as they came: MapLibre holds on to them for reading what's under the pointer.
  for (const id of LAND) {
    const address = map.getSource<VectorTileSource>(id)?.tiles?.[0];
    const view = map.style?.tileManagers[id];
    for (const key of address && view ? view.getIds() : []) {
      const tile = view!.getTileByID(key);
      if (!tile?.latestRawTileData) continue;
      const { z, x, y } = tile.tileID.canonical;
      // Closer than the source goes, it's a part cut out of a tile. Those tiles are on the device (SHELF).
      if (z > view!.getSource().maxzoom) continue;
      kept.set(address!.replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`), tile.latestRawTileData as ArrayBuffer);
    }
  }
}

function ask(own: OwnTiles, url: string): Asked {
  const [what, z, x, y] = url.slice(`${SCHEME}://`.length).split("/");
  const stop = new AbortController();
  const drop = () => asked.get(url) === tile && asked.delete(url);
  const had = kept.get(url);
  // The others of them are asked for within moments of the first, or not wanted anymore.
  if (had) setTimeout(() => kept.clear(), SHARED_MS);
  const coming = had ? Promise.resolve({ data: had, from: "own" }) : own.get(what!.split("-")[0] as What, Number(z), Number(x), Number(y), stop.signal);
  const answer = coming.then(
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

/** `addProtocol`'s part of it. Who has a map tells MapLibre: this file comes before that library. */
export const ownProtocol: AddProtocolAction = async ({ url }, abort) => ({ data: await ownTile(url, abort.signal) });

/** Gets our own map's tiles ready (lib/own-map/tiles). Asks which month is in use right away, while the page still loads the map itself. `houses`: whether 3D buildings are on. */
export function startOwnMap(houses: () => boolean) {
  if (tiles) return;
  tiles = new OwnTiles({
    base: OWN_MAP_URL,
    carto: cartoTiles,
    fetch: (url, init) => fetch(url, init),
    early: (path) => {
      const kept = window.__land?.[path];
      delete window.__land?.[path];
      return kept;
    },
    shelf: shelf(),
    // Its houses have heights where CARTO's mostly don't. Without them CARTO's comes quicker abroad.
    abroad: () => houses() || ownMapAsked(),
    weak: weakLine,
    note: {
      read: () => localStorage.getItem(MONTH_KEY),
      write: (text) => {
        try {
          localStorage.setItem(MONTH_KEY, text);
        } catch {
          // Full or blocked: it's asked for again next time.
        }
      },
    },
  });
  void tiles.month();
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

/** Neither its tiles nor ours have come so far, on any of the page's maps. */
export const ownMapGone = () => !someCame && failures >= 4;

/** How long until tiles that failed are asked for again, longer each time. With the connection back it's at once. */
const AGAIN_MS = 15_000;
const AGAIN_MAX_MS = 120_000;

/** MapLibre asks once for a tile, and where it failed the land stays away until the map is moved. */
function askAgain(map: MlMap): () => void {
  const failed = new Map<string, { source: string; id: { z: number; x: number; y: number } }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = AGAIN_MS;
  const again = () => {
    clearTimeout(timer);
    timer = undefined;
    const now = [...failed.values()];
    failed.clear();
    for (const source of LAND) {
      const ids = now.filter((f) => f.source === source).map((f) => f.id);
      if (ids.length && map.getSource(source)) map.refreshTiles(source, ids);
    }
  };
  const back = () => {
    wait = AGAIN_MS;
    again();
  };
  const onError = (event: object) => {
    const e = event as { sourceId?: string; tile?: { tileID: { canonical: { z: number; x: number; y: number } } } };
    if (!e.tile || !e.sourceId || !LAND.includes(e.sourceId)) return;
    const { z, x, y } = e.tile.tileID.canonical;
    failed.set(`${e.sourceId}/${z}/${x}/${y}`, { source: e.sourceId, id: { z, x, y } });
    if (timer) return;
    timer = setTimeout(again, wait);
    wait = Math.min(wait * 2, AGAIN_MAX_MS);
  };
  map.on("error", onError);
  window.addEventListener("online", back);
  return () => {
    clearTimeout(timer);
    map.off("error", onError);
    window.removeEventListener("online", back);
  };
}

/**
 * Names CARTO on this map once one of its tiles is on a map, and asks again for tiles that failed. `none` runs when
 * neither its tiles nor ours come. What it returns is for when the map goes: out of sight, what's on it is kept.
 */
export function watchOwnMap(map: MlMap, none: () => void): () => void {
  const look = () => {
    if (ownMapGone()) return none();
    const source = map.getSource(MAP_SOURCE);
    if (!cartoUsed || !source) return;
    source.attribution = `${OSM_CREDIT} ${CARTO_CREDIT}`;
    // What makes MapLibre's credits read their sources again.
    map.fire("sourcedata", { dataType: "source", sourceDataType: "metadata" });
  };
  watching.add(look);
  map.on("style.load", look);
  const enough = askAgain(map);
  forgetOnceRemoved(map);
  return () => {
    enough();
    if (document.hidden) keepLand(map);
    watching.delete(look);
    map.off("style.load", look);
  };
}
