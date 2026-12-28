import { withTimeout } from "../api/http";
import { LruCache } from "../lru";
import { IS_STATIC_BUNDLE } from "../platform";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { picturesFor, SQUARE, type SurgeSource, type Tile } from "./model";

/** The server may ask NOAA again meanwhile. */
const PATIENCE_MS = 45_000;
/** A quarter of a megabyte each: some screens' worth. */
const kept = new LruCache<Uint8Array | "nothing">({ maxEntries: 40 });
const inflight = new Map<string, Promise<Uint8Array | null>>();

async function load(source: SurgeSource, tile: Tile): Promise<Uint8Array | null> {
  if (IS_STATIC_BUNDLE) return (await import("../native/surge-native")).nativeSurge(source, tile);
  const res = await fetch(`/api/surge/${source.id}/${tile.z}/${tile.x}/${tile.y}`, { signal: withTimeout(null, PATIENCE_MS) });
  if (!res.ok) throw new Error(`Surge map: ${res.status}`);
  const cells = await gunzipIfNeeded(new Uint8Array(await res.arrayBuffer()), SQUARE * SQUARE);
  if (cells.length && cells.length !== SQUARE * SQUARE) throw new Error("The surge map came cut short");
  return cells.length ? cells : null;
}

/** A square's heights, one byte each (model.ts SURGE), for the map and for the words alike. Null where no map reaches. */
export function surgeCells(source: SurgeSource, tile: Tile): Promise<Uint8Array | null> {
  if (!picturesFor(source, tile).length) return Promise.resolve(null);
  const key = `${source.id}/${tile.z}/${tile.x}/${tile.y}`;
  const have = kept.get(key);
  if (have) return Promise.resolve(have === "nothing" ? null : have);
  let pending = inflight.get(key);
  if (!pending) {
    pending = load(source, tile)
      .then((cells) => {
        kept.set(key, cells ?? "nothing");
        return cells;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}
