import { addProtocol, type Map as MlMap, type StyleSpecification } from "maplibre-gl";
import { withBasemapKey } from "@/lib/map/basemap-key";
import { basemapUrl } from "@/lib/map/style";
import { MAP_SOURCE, OSM_CREDIT } from "@/lib/own-map/style";
import { OWN_MAP_URL } from "@/lib/own-map/switch";
import { OwnTiles, type What } from "@/lib/own-map/tiles";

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
async function cartoTiles(): Promise<string> {
  const res = await fetch(withBasemapKey(basemapUrl("dark"), KEY));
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
        .then(() => (++puts % 200 === 0 ? trim() : undefined))
        .catch(() => {});
    },
  };
};

let tiles: OwnTiles | null = null;

/** Our own map's tiles for MapLibre (lib/own-map/tiles). Asks which month is in use right away, while the page still loads the map itself. */
export function startOwnMap() {
  if (tiles) return;
  const own = (tiles = new OwnTiles({
    base: OWN_MAP_URL,
    carto: cartoTiles,
    fetch: (url, init) => fetch(url, init),
    shelf: shelf(),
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
  }));
  void own.month();
  addProtocol(SCHEME, async ({ url }, abort) => {
    const [what, z, x, y] = url.slice(`${SCHEME}://`.length).split("/");
    try {
      const { data, from } = await own.get(what as What, Number(z), Number(x), Number(y), abort.signal);
      someCame = true;
      if (from === "carto" && !cartoUsed) {
        cartoUsed = true;
        tell();
      }
      return { data };
    } catch (err) {
      if (!abort.signal.aborted && !someCame && ++failures === 4) tell();
      throw err;
    }
  });
}

/** One tile of the whole world: true when there's a map to be had again. */
export async function ownMapThere(signal: AbortSignal): Promise<boolean> {
  return !!tiles && tiles.get("map", 0, 0, 0, signal).then(
    () => (someCame = true),
    () => false,
  );
}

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
  return () => {
    watching.delete(look);
    map.off("style.load", look);
  };
}
