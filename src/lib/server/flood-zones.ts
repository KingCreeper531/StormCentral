import "server-only";
import { gzipSync } from "node:zlib";
import { USER_AGENT } from "../feeds/upstream";
import { askFema, type Tile } from "../flood-zones/fema";
import { MASK_ZOOM } from "../flood-zones/mask";
import { packZones } from "../flood-zones/mask-pack";
import { LruCache } from "../lru";
import { decodePng } from "./png";

const DAY = 86_400_000;
/** FEMA changes its map county by county, a few times a year. */
const KEEP_MS = 30 * DAY;
/** A square with a hole in FEMA's map, twice the same: mostly open water between two counties' maps. */
const KEEP_UNSURE_MS = 7 * DAY;
/** While FEMA is down, an older copy goes out for this long before it's asked again. */
const KEEP_OLD_MS = 10 * 60_000;
/** It has answered after 25 seconds. It cuts others off itself, after about 5. */
const PATIENCE_MS = 30_000;
/** No new try after this, so the answer gets here before Cloudflare gives up at 100 seconds. */
const TRY_UNTIL_MS = 45_000;
const MAX_PICTURE = 6_000_000;
/** Pictures asked for at one time. */
const AT_ONCE = 6;
/** As many again wait their turn a few times over. More than that would only be answered after everybody has gone. */
const IN_LINE = 40;

export interface FloodZones {
  /** The square's zones, packed (flood-zones/mask.ts) and gzipped. */
  body: Uint8Array;
  /** Milliseconds this copy is still good for. */
  keepMs: number;
}
interface Saved {
  body: Uint8Array;
  until: number;
}

const saved = new LruCache<Saved>({ maxEntries: 8_000, maxBytes: 48_000_000, sizeOf: (s) => s.body.length + 200 });
const inflight = new Map<string, Promise<FloodZones>>();
const keyOf = (t: Tile) => `${t.x}/${t.y}`;

let running = 0;
const waiting: (() => void)[] = [];
/** At most AT_ONCE of these run; the rest wait their turn, and give up when it comes after `until`. */
async function inTurn<T>(until: number, run: () => Promise<T>): Promise<T> {
  if (waiting.length >= IN_LINE) throw new Error("Too many flood zones are being asked for");
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    if (Date.now() > until) throw new Error("FEMA took too long");
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(PATIENCE_MS) });
  if (!res.ok) throw new Error(`FEMA answered ${res.status}`);
  return res;
}

async function pixels(url: string, until: number) {
  const bytes = await inTurn(until, async () => new Uint8Array(await (await get(url)).arrayBuffer()));
  if (bytes.length > MAX_PICTURE) throw new Error("FEMA's picture is too big");
  return decodePng(bytes);
}

/** The saved copy of a square, if there's a good one. */
export function savedFloodZones(x: number, y: number, now = Date.now()): FloodZones | null {
  const hit = saved.get(keyOf({ z: MASK_ZOOM, x, y }));
  return hit && hit.until > now ? { body: hit.body, keepMs: hit.until - now } : null;
}

async function load(tile: Tile): Promise<FloodZones> {
  const key = keyOf(tile);
  try {
    const until = Date.now() + TRY_UNTIL_MS;
    const mask = await askFema(tile, { pixels: (url) => pixels(url, until), json: (url) => inTurn(until, async () => (await get(url)).json()), until });
    const body = new Uint8Array(gzipSync(packZones(mask.zones), { level: 9 }));
    const keepMs = mask.unsure ? KEEP_UNSURE_MS : KEEP_MS;
    saved.set(key, { body, until: Date.now() + keepMs });
    return { body, keepMs };
  } catch (err) {
    const old = saved.get(key);
    if (!old) throw err;
    old.until = Date.now() + KEEP_OLD_MS;
    return { body: old.body, keepMs: KEEP_OLD_MS };
  }
}

/** A square of FEMA's flood map: the saved copy, or FEMA asked once for everyone who wants it now. */
export function floodZones(x: number, y: number): Promise<FloodZones> {
  const hit = savedFloodZones(x, y);
  if (hit) return Promise.resolve(hit);
  const tile = { z: MASK_ZOOM, x, y };
  const key = keyOf(tile);
  let pending = inflight.get(key);
  if (!pending) {
    pending = load(tile).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

/** Whether someone is already waiting for this square, so one more asks FEMA for nothing. */
export const askingForFloodZones = (x: number, y: number) => inflight.has(keyOf({ z: MASK_ZOOM, x, y }));
