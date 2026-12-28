import "server-only";
import { trueNow } from "../feeds/true-time";
import { EU_BACK_MS, EU_LOOP_MS, EU_STEP_MS, europeStamp, readEuropeStamp } from "../radar/europe/tiles";
import { pictureOf, tidy, tileOf, type Picture } from "./europe-picture";

/**
 * Europe's radar from OPERA's open file store (radar/europe/grid.ts has whose it is and the terms), for everybody who
 * looks at Europe at once: each picture is fetched and worked out one time, when the first of them asks for it.
 * Nothing runs while nobody looks, and nothing is written to the disk.
 *
 * Measured on ten of OPERA's own files (November 4, 2026; ARCHITECTURE.md, "Europe's radar"): 1.8 MB to fetch, 0.45 s of
 * one core in turns of at most some 30 ms, 0.8 MB kept.
 */

/** The store and its twin, which gets its own copy of everything: each is tried on its own. */
const STORES = ["https://s3.r1.cloud.eumetsat.int/openradar-24h", "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup"] as const;
const HEADERS = { "User-Agent": "StormCentral radar" };

/** So long a list stands. A new picture comes every 5 minutes, some 5 to 10 minutes after its time. */
const LIST_MS = 45_000;
/** A list that couldn't be had is asked for again after this long; until then, and this long at most, the old one stands. */
const AGAIN_MS = 30_000;
const LIST_OLD_MS = 60 * 60_000;
const LIST_WAIT_MS = 10_000;
const FILE_WAIT_MS = 30_000;
/** Files are about 2 MB. */
const MAX_FILE = 12 << 20;
/** The longest loop has 26 pictures; and never more than this in all. */
const KEEP = 28;
const KEEP_BYTES = 40 << 20;
/** After this long without anybody looking, everything goes. */
const IDLE_MS = 15 * 60_000;
/** A picture that failed isn't tried again sooner. */
const FAILED_MS = 60_000;
/** So long a tile waits for its picture: a new loop has a dozen of them ahead of it. */
const TILE_WAIT_MS = 25_000;

interface Entry {
  picture: Promise<Picture>;
  size: number;
  used: number;
}

interface State {
  list: { times: number[]; at: number; good: number };
  asking: Promise<number[]> | null;
  /** The store that answered last is asked first. */
  store: number;
  pictures: Map<number, Entry>;
  failed: Map<number, number>;
  /** Pictures to make, and what to tell when each is done. */
  wanted: Map<number, { done: (p: Picture) => void; fail: (err: unknown) => void }>;
  making: boolean;
  /** Tiles are drawn one after the other. */
  line: Promise<unknown>;
  idle: ReturnType<typeof setTimeout> | null;
}
/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralEurope?: State };
const s = (g.__stormcentralEurope ??= { list: { times: [], at: 0, good: 0 }, asking: null, store: 0, pictures: new Map(), failed: new Map(), wanted: new Map(), making: false, line: Promise.resolve(), idle: null });

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10).replace(/-/g, "/");
const fileOf = (time: number) => `${dayOf(time)}/OPERA/COMP/OPERA@${europeStamp(time)}@0@DBZH.h5`;

/** Asks one store, and the other when that one fails. */
async function fromStores<T>(ask: (base: string) => Promise<T>): Promise<T> {
  let why: unknown;
  for (let i = 0; i < STORES.length; i++) {
    const n = (s.store + i) % STORES.length;
    try {
      const got = await ask(STORES[n]!);
      s.store = n;
      return got;
    } catch (err) {
      why = err;
    }
  }
  throw why;
}

async function get(url: string, ms: number): Promise<Response> {
  const res = await fetch(url, { cache: "no-store", headers: HEADERS, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`Europe's radar: ${res.status}`);
  return res;
}

/** The times in a store's list of files (S3's XML). */
export function timesIn(xml: string): number[] {
  if (!xml.includes("<ListBucketResult")) throw new Error("Europe's radar: not a list of files");
  return [...xml.matchAll(/<Key>[^<]*\/OPERA@(\d{8}T\d{4})@0@DBZH\.h5<\/Key>/g)].map((m) => readEuropeStamp(m[1]!)).filter((t) => t !== null);
}

async function askList(now: number): Promise<number[]> {
  const from = now - EU_BACK_MS - EU_LOOP_MS;
  const days = [...new Set([dayOf(from), dayOf(now)])];
  const lists = await fromStores((base) =>
    Promise.all(
      days.map(async (day, i) => {
        // Names sort by time: a day has three kinds of them every quarter of an hour, and only the last hours are of use.
        const after = i === 0 ? `&start-after=${encodeURIComponent(`${day}/OPERA/COMP/OPERA@${europeStamp(from)}`)}` : "";
        return timesIn(await (await get(`${base}/?list-type=2&max-keys=1000&prefix=${encodeURIComponent(`${day}/OPERA/COMP/OPERA@`)}${after}`, LIST_WAIT_MS)).text());
      }),
    ),
  );
  const times = [...new Set(lists.flat())].filter((t) => t >= from && t <= now + 60_000).sort((a, b) => a - b);
  if (!times.length) throw new Error("Europe's radar: no pictures");
  return times;
}

/** When there are pictures of, oldest first: every ten minutes, and the newest. The newest is made ready meanwhile. Throws when nobody can say. */
export async function europeTimes(minutes: number): Promise<number[]> {
  // The backup copy (failover.sh) has no memory from one question to the next: each tile would fetch the whole picture.
  if (process.env.VERCEL) throw new Error("Europe's radar: not on this server");
  looked();
  const now = trueNow();
  if (Date.now() - s.list.at > LIST_MS) {
    s.asking ??= askList(now)
      .then((times) => {
        s.list = { times, at: Date.now(), good: Date.now() };
        return times;
      })
      .catch((err: unknown) => {
        s.list.at = Date.now() - LIST_MS + AGAIN_MS;
        if (Date.now() - s.list.good > LIST_OLD_MS) s.list.times = [];
        if (!s.list.times.length) throw err;
        return s.list.times;
      })
      .finally(() => (s.asking = null));
    await s.asking;
  }
  const { times } = s.list;
  const newest = times.at(-1);
  if (newest === undefined) throw new Error("Europe's radar: no pictures");
  void europePicture(newest).catch(() => {});
  return times.filter((t) => (t % EU_LOOP_MS === 0 && t >= newest - minutes * 60_000) || t === newest);
}

/** Starts the time anew after which everything goes. */
function looked() {
  if (s.idle) clearTimeout(s.idle);
  s.idle = setTimeout(() => {
    s.idle = null;
    s.pictures.clear();
    s.failed.clear();
    s.list = { times: [], at: 0, good: 0 };
    if (!s.making) tidy();
  }, IDLE_MS);
  s.idle.unref();
}

/** A picture, ready for tiles. Rejects when there's none, or it can't be had. */
export function europePicture(time: number): Promise<Picture> {
  const had = s.pictures.get(time);
  if (had) {
    had.used = Date.now();
    return had.picture;
  }
  const failed = s.failed.get(time);
  if (failed !== undefined && Date.now() - failed < FAILED_MS) return Promise.reject(new Error("Europe's radar: this picture just failed"));
  const picture = new Promise<Picture>((done, fail) => s.wanted.set(time, { done, fail }));
  s.pictures.set(time, { picture, size: 0, used: Date.now() });
  void make();
  return picture;
}

/** Makes what's wanted, one at a time and the newest first, with a rest after each as long as it took: the server has other things to do. */
async function make() {
  if (s.making) return;
  s.making = true;
  while (s.wanted.size) {
    const time = Math.max(...s.wanted.keys());
    const { done, fail } = s.wanted.get(time)!;
    s.wanted.delete(time);
    let took = 0;
    try {
      const file = await fromStores(async (base) => {
        const res = await get(`${base}/${fileOf(time).split("/").map(encodeURIComponent).join("/")}`, FILE_WAIT_MS);
        if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE) throw new Error("Europe's radar: too big a file");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > MAX_FILE) throw new Error("Europe's radar: too big a file");
        return bytes;
      });
      const from = performance.now();
      const picture = await pictureOf(file);
      took = performance.now() - from;
      const entry = s.pictures.get(time);
      if (entry) entry.size = picture.size;
      s.failed.delete(time);
      done(picture);
    } catch (err) {
      s.pictures.delete(time);
      s.failed.set(time, Date.now());
      if (s.failed.size > 100) s.failed.delete(s.failed.keys().next().value!);
      fail(err);
    }
    letGo();
    if (took) await new Promise((r) => setTimeout(r, Math.min(1_000, took)));
  }
  s.making = false;
  if (!s.idle) tidy();
}

/** Keeps within the limits: what nobody has asked for the longest goes first. */
function letGo() {
  const ready = [...s.pictures].filter(([time, e]) => e.size && !s.wanted.has(time)).sort((a, b) => a[1].used - b[1].used);
  let bytes = ready.reduce((n, [, e]) => n + e.size, 0);
  let n = ready.length;
  for (const [time, e] of ready) {
    if (n <= KEEP && bytes <= KEEP_BYTES) return;
    s.pictures.delete(time);
    bytes -= e.size;
    n--;
  }
}

/** Whether there can be a picture of this time at all: nobody makes this server look for others. */
export const europeHas = (time: number, now = trueNow()) => time % EU_STEP_MS === 0 && time <= now && time >= now - EU_BACK_MS - 60 * 60_000;

/** A tile as a PNG; null where it has nothing to show. Rejects when its picture can't be had, or not in time. */
export async function europeTile(time: number, z: number, x: number, y: number): Promise<Buffer | null> {
  looked();
  let late: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<never>((_, no) => (late = setTimeout(() => no(new Error("Europe's radar: not ready yet")), TILE_WAIT_MS)));
  const picture = await Promise.race([europePicture(time), wait]).finally(() => clearTimeout(late));
  const drawn = s.line.then(() => new Promise<void>((turn) => setImmediate(turn))).then(() => tileOf(picture, z, x, y));
  s.line = drawn.catch(() => {});
  return drawn;
}

/** For the health page: nothing while nobody looks. */
export const europeHealth = () => (s.list.good ? { newest: s.list.times.length ? new Date(s.list.times.at(-1)!).toISOString() : null, pictures: s.pictures.size, store: s.store ? "backup" : "main" } : undefined);

/** For tests. */
export function forgetEurope() {
  if (s.idle) clearTimeout(s.idle);
  Object.assign(s, { list: { times: [], at: 0, good: 0 }, asking: null, store: 0, idle: null });
  s.pictures.clear();
  s.failed.clear();
  s.wanted.clear();
}
