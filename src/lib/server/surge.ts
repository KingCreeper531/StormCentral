import "server-only";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { surgeFeed } from "../feeds/surge";
import { USER_AGENT } from "../feeds/upstream";
import { LruCache } from "../lru";
import { askSurge, forecastSource, prover, riskSource, type SurgeSource, type Tile } from "../surge/model";
import { decodePng } from "./png";
import { turns } from "./turns";

const pack = promisify(gzip);

const PATIENCE_MS = 20_000;
const TRY_UNTIL_MS = 40_000;
const MAX_PICTURE = 3_000_000;

/** A square is some KB packed; the empty ones a few hundred bytes. A whole coast at every zoom fits. */
const saved = new LruCache<Uint8Array>({ maxEntries: 4_000, maxBytes: 24_000_000, sizeOf: (b) => b.length + 200 });
const inflight = new Map<string, Promise<Uint8Array>>();
const inTurn = turns(4, 60, "surge maps");
const keyOf = (id: string, t: Tile) => `${id}/${t.z}/${t.x}/${t.y}`;

/** The map an address means, or null when there's none, or another by now. */
export async function surgeSource(id: string): Promise<SurgeSource | null> {
  if (id.startsWith("category-")) return riskSource(id.slice("category-".length));
  const now = forecastSource(await surgeFeed.load(new URLSearchParams()));
  return now?.id === id ? now : null;
}

async function pixels(url: string, until: number) {
  const bytes = await inTurn(until, async () => {
    const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(PATIENCE_MS) });
    if (!res.ok) throw new Error(`NOAA's surge map answered ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  });
  if (bytes.length > MAX_PICTURE) throw new Error("NOAA's surge picture is too big");
  return decodePng(bytes);
}

const prove = prover((url) => pixels(url, Date.now() + TRY_UNTIL_MS));

export const savedSurge = (id: string, tile: Tile) => saved.get(keyOf(id, tile)) ?? null;
export const askingForSurge = (id: string, tile: Tile) => inflight.has(keyOf(id, tile));

/** A square of a surge map, gzipped (empty where no map reaches): the saved copy, or NOAA asked once for everyone who wants it now. */
export function surgeSquare(source: SurgeSource, tile: Tile): Promise<Uint8Array> {
  const hit = savedSurge(source.id, tile);
  if (hit) return Promise.resolve(hit);
  const key = keyOf(source.id, tile);
  let pending = inflight.get(key);
  if (!pending) {
    const until = Date.now() + TRY_UNTIL_MS;
    pending = prove(source)
      .then(() => askSurge(source, tile, (url) => pixels(url, until)))
      .then(async (cells) => {
        const body = cells ? new Uint8Array(await pack(cells)) : new Uint8Array();
        saved.set(key, body);
        return body;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}
