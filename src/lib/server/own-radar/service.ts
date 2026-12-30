import "server-only";
import { cpus, freemem, loadavg } from "node:os";
import { HttpError } from "@/lib/api/http-error";
import { trueNow } from "@/lib/feeds/true-time";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { BACK_MS, isOwnSource, OWN_SOURCES, STEP_MS, type OwnSourceId } from "@/lib/radar/own/tiles";
import { BRAZIL } from "./brazil";
import { EUROPE } from "./europe";
import { ITALY } from "./italy";
import { SINGAPORE } from "./singapore";
import { pictureOf, tileOf, type Picture } from "./picture";
import type { Get, OwnSource, Side } from "./source";

/**
 * Radar pictures of other countries that our own server makes from their data, for everybody who looks there at once:
 * each picture is fetched and worked out one time, when the first of them asks for it. Nothing runs while nobody looks,
 * and nothing is written to the disk. All countries share one queue: never are two pictures worked on together.
 *
 * Measured (ARCHITECTURE.md, "Radar our server makes"): Europe on a wet day 2.7 MB to fetch, 0.65 to 0.9 s of one core in
 * turns of at most some 35 ms, and 1.4 MB kept.
 */

const SOURCES: Record<OwnSourceId, OwnSource> = { opera: EUROPE, brazil: BRAZIL, italy: ITALY, singapore: SINGAPORE };

const HEADERS = { "User-Agent": "StormCentral radar" };

/** So long a list stands. */
const LIST_MS = 45_000;
/** A list that couldn't be had is asked for again after this long; until then, and this long at most, the old one stands. */
const AGAIN_MS = 30_000;
const LIST_OLD_MS = 60 * 60_000;
const FILE_WAIT_MS = 30_000;
/** All of a picture's files have this long together: the other countries wait in the same line. */
const PICTURE_MS = 20_000;
/** The largest files are some 5 MB. */
const MAX_FILE = 12 << 20;
/** The longest loop has 26 pictures; and never more than this in all, for all countries together. */
const KEEP = 40;
/** On a server of its own (radar-server/) there's room for every country's whole loop. */
/** What the system lets such a program have, in MB: from vps/europe.sh, which sets the limit with the same number. 0: beside the app. */
const allowed = () => Number(process.env.RADAR_MEMORY_MB) || 0;
/** A fifth of it: half is for the program and the picture it works on (0.2 GB in a try with all countries' loops), and there's room for a bad day. */
const KEEP_MB = allowed() ? Math.max(48, Math.floor(allowed() / 5)) : 48;
const KEEP_BYTES = KEEP_MB << 20;
const KEEP_MOST = Math.max(KEEP, KEEP * Math.floor(KEEP_MB / 48));
/** After this long without anybody looking at a country, everything of it goes. */
const IDLE_MS = 15 * 60_000;
/** A picture that failed isn't tried again sooner. */
const FAILED_MS = 20_000;
/** So long a tile waits for its picture: a new loop has a dozen of them ahead of it. */
const TILE_WAIT_MS = 25_000;
/** Working on a picture takes some 100 MB for a second. With less than this left on the machine (a build of the app is running) it's put off. */
const ROOM_LEFT = 400 << 20;
/** And so much of its own limit has to be left on a server of its own. */
const WORK_MB = 130;
/**
 * In the app its limit counts as the machine's does (`availableMemory` knows both): the warnings live there. On a server of
 * its own (radar-server/) that limit is made for these pictures alone, and close to what they need: each is asked for itself.
 */
function shortOf(): string | null {
  if (!allowed()) return process.availableMemory() < ROOM_LEFT ? "the server is short of memory" : null;
  if (freemem() < ROOM_LEFT) return "the server is short of memory";
  return process.memoryUsage.rss() / 2 ** 20 + WORK_MB > allowed() ? "the program has too little memory of its own" : null;
}

/**
 * The warnings, the next-hour map and a build of the app go first: with the processors busier than this (the load of the
 * last minute, for each of them) a picture is put off, and tried again this much later, as long as somebody waits.
 */
const BUSY = 0.8;
const PUT_OFF_MS = 2_000;
const PUT_OFF_TIMES = 10;
/** Where a picture takes this much of a processor, a new one is made every ten minutes instead of five. */
const SLOW_CPU_MS = 2_000;

/**
 * Which of OWN_SOURCES this server makes pictures of, unless its environment says otherwise: none. Without Europe's the
 * map has Germany's and the Netherlands' radar from their own services (`tableOf`, lib/radar/intl-table.ts).
 */
const ON_BY_DEFAULT = "";
let told = "";
/** `ABROAD_RADAR=off` in app.env, or a shorter list, overrules it without a new version. (OWN_RADAR in setup.env is our own map of the US.) A name nobody knows counts for nothing, and is told once. */
function isNamed(src: OwnSourceId): boolean {
  const asked = process.env.ABROAD_RADAR ?? ON_BY_DEFAULT;
  const names = asked.split(",").map((x) => x.trim()).filter(Boolean);
  const unknown = names.filter((x) => x !== "off" && !isOwnSource(x));
  if (unknown.length && told !== asked) {
    told = asked;
    console.warn(`[own radar] ABROAD_RADAR names what isn't there: ${unknown.join(", ")}. There are: ${OWN_SOURCES.join(", ")}, off.`);
  }
  return !names.includes("off") && names.includes(src);
}

interface Entry {
  src: OwnSourceId;
  time: number;
  picture: Promise<Picture>;
  size: number;
  used: number;
}
interface Wanted {
  src: OwnSourceId;
  time: number;
  done: (p: Picture) => void;
  fail: (err: unknown) => void;
}
interface Watched {
  list: { times: number[]; at: number; good: number };
  asking: Promise<number[]> | null;
  idle: ReturnType<typeof setTimeout> | null;
}
interface State {
  watched: Partial<Record<OwnSourceId, Watched>>;
  pictures: Map<string, Entry>;
  failed: Map<string, number>;
  wanted: Map<string, Wanted>;
  making: boolean;
  /** How much of a processor the last pictures took, ms. The least counts: the rest was others' work. */
  cpu: number[];
  /** Why the last pictures failed, since one came out well. */
  bad: string[];
  /** The country whose picture failed last. */
  trouble: OwnSourceId | null;
  /** The room pictures are worked on in, used again for the next one. Given back once nobody looks. */
  room: Uint8Array<ArrayBuffer> | null;
  /** Tiles are drawn one after the other. */
  line: Promise<unknown>;
}
/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralOwnRadar?: State };
const s: State = (g.__stormcentralOwnRadar ??= { watched: {}, pictures: new Map(), failed: new Map(), wanted: new Map(), making: false, cpu: [], bad: [], trouble: null, room: null, line: Promise.resolve() });

const fail = (what: string) => new Error(`Own radar: ${what}`);
const keyOf = (src: OwnSourceId, time: number) => `${src} ${time}`;

const getFor =
  (whole?: AbortSignal): Get =>
  async (url, ms = FILE_WAIT_MS) => {
  const res = await fetch(url, { cache: "no-store", headers: HEADERS, signal: whole ? AbortSignal.any([whole, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
  if (!res.ok) throw new HttpError(`Own radar: ${res.status} from ${new URL(url).host}`, res.status, url);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE) throw fail("too big a file");
  // Counted while it comes: the server that sends it needn't say how long it is, and the warnings live in this memory too.
  const parts: Uint8Array[] = [];
  let size = 0;
  if (res.body)
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MAX_FILE) throw fail("too big a file"); // Leaving the loop ends the download.
      parts.push(part);
    }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
};
/** Notes that somebody looks at a country, and starts the time anew after which everything of it goes. */
function looked(src: OwnSourceId): Watched {
  const w = (s.watched[src] ??= { list: { times: [], at: 0, good: 0 }, asking: null, idle: null });
  if (w.idle) clearTimeout(w.idle);
  w.idle = setTimeout(() => {
    delete s.watched[src];
    for (const [key, e] of s.pictures) if (e.src === src && !s.wanted.has(key)) s.pictures.delete(key);
    if (!s.making && !Object.keys(s.watched).length) s.room = null;
    // An old reason says nothing of now, when nobody tries any more.
    if (!Object.keys(s.watched).length) s.bad = [];
  }, IDLE_MS);
  w.idle.unref();
  return w;
}

/** When there are pictures of, oldest first: those of a loop's steps, and the newest. The newest is made ready meanwhile. Throws when nobody can say. */
export async function ownTimes(src: OwnSourceId, minutes: number): Promise<number[]> {
  // The backup copy (failover.sh) has no memory from one question to the next: each tile would make the whole picture.
  if (!isOn(src)) throw fail("not on this server");
  const source = SOURCES[src];
  const w = looked(src);
  const stands = source.listMs ?? LIST_MS;
  if (Date.now() - w.list.at > stands) {
    const now = trueNow();
    const from = now - BACK_MS - source.loopMs;
    w.asking ??= source
      .list(now, from, getFor())
      .then((all) => {
        const times = [...new Set(all)].filter((t) => t >= from && t <= now + 60_000).sort((a, b) => a - b);
        if (!times.length) throw fail("no pictures");
        w.list = { times, at: Date.now(), good: Date.now() };
        return times;
      })
      .catch((err: unknown) => {
        w.list.at = Date.now() - stands + AGAIN_MS;
        if (Date.now() - w.list.good > LIST_OLD_MS) w.list.times = [];
        if (!w.list.times.length) throw err;
        return w.list.times;
      })
      .finally(() => (w.asking = null));
    await w.asking;
  }
  const slow = s.cpu.length >= 3 && Math.min(...s.cpu) > SLOW_CPU_MS;
  const times = slow ? w.list.times.filter((t) => t % source.loopMs === 0) : w.list.times;
  const newest = times.at(-1);
  if (newest === undefined) throw fail("no pictures");
  void ownPicture(src, newest).catch(() => {});
  return times.filter((t) => (t % source.loopMs === 0 && t >= newest - minutes * 60_000) || t === newest);
}

/** A picture, ready for tiles. Rejects when there's none, or it can't be had. */
export function ownPicture(src: OwnSourceId, time: number): Promise<Picture> {
  const key = keyOf(src, time);
  const had = s.pictures.get(key);
  if (had) {
    had.used = Date.now();
    return had.picture;
  }
  const failed = s.failed.get(key);
  if (failed !== undefined && Date.now() - failed < FAILED_MS) return Promise.reject(fail("this picture just failed"));
  const picture = new Promise<Picture>((done, no) => s.wanted.set(key, { src, time, done, fail: no }));
  s.pictures.set(key, { src, time, picture, size: 0, used: Date.now() });
  void make();
  return picture;
}

/** Makes what's wanted, one at a time and the newest first, with a rest after each as long as it took: the server has other things to do. */
async function make() {
  if (s.making) return;
  s.making = true;
  while (s.wanted.size) {
    // The newest first; but a country whose last picture failed lets the others go before it.
    const rank = (w: Wanted) => w.time - (w.src === s.trouble ? 1e12 : 0);
    const [key, one] = [...s.wanted].reduce((a, b) => (rank(b[1]) > rank(a[1]) ? b : a));
    s.wanted.delete(key);
    const { width, height, read } = SOURCES[one.src];
    let took = 0;
    try {
      for (let i = 0; loadavg()[0]! > BUSY * cpus().length; i++) {
        if (i === PUT_OFF_TIMES) throw fail("the server is busy");
        await new Promise((r) => setTimeout(r, PUT_OFF_MS));
      }
      const before = process.cpuUsage();
      const short = shortOf();
      if (short) throw fail(short);
      const size = width * height;
      if (!s.room || s.room.length < size) s.room = new Uint8Array(size);
      const px = s.room.subarray(0, size).fill(UNSEEN);
      const radars = await read(one.time, px, getFor(AbortSignal.timeout(PICTURE_MS)));
      const from = performance.now();
      const picture = await pictureOf(SOURCES[one.src], px, radars);
      took = performance.now() - from;
      const used = process.cpuUsage(before);
      s.cpu = [...s.cpu.slice(-4), (used.user + used.system) / 1000];
      const entry = s.pictures.get(key);
      if (entry) entry.size = picture.size;
      s.failed.delete(key);
      s.bad = [];
      if (s.trouble === one.src) s.trouble = null;
      one.done(picture);
    } catch (err) {
      s.pictures.delete(key);
      s.failed.set(key, Date.now());
      s.trouble = one.src;
      s.bad = [...s.bad.slice(-2), err instanceof Error ? err.message : String(err)];
      if (s.failed.size > 100) s.failed.delete(s.failed.keys().next().value!);
      one.fail(err);
    }
    letGo();
    if (took) await new Promise((r) => setTimeout(r, Math.min(1_000, took)));
  }
  s.making = false;
  if (!Object.keys(s.watched).length) s.room = null;
}

/** Keeps within the limits: what nobody has asked for the longest goes first. */
function letGo() {
  const ready = [...s.pictures].filter(([, e]) => e.size).sort((a, b) => a[1].used - b[1].used);
  let bytes = ready.reduce((n, [, e]) => n + e.size, 0);
  let n = ready.length;
  for (const [key, e] of ready) {
    if (n <= KEEP_MOST && bytes <= KEEP_BYTES) return;
    s.pictures.delete(key);
    bytes -= e.size;
    n--;
  }
}

/** Why no picture can be made now, or null: there's no room, or three in a row have failed. */
export const cannotMake = (): string | null => shortOf() ?? (s.bad.length >= 3 ? s.bad.at(-1)! : null);

/**
 * For whoever installs or updates the program (vps/): whether it can make a picture here, with this memory. A made-up one of
 * Europe's size, a storm over Paris, and its tile; nobody outside is asked. Says what's wrong, or null.
 */
export async function tryOut(): Promise<string | null> {
  const short = shortOf();
  if (short) return short;
  const px = new Uint8Array(EUROPE.width * EUROPE.height).fill(CLEAR);
  const [x, y] = EUROPE.toPicture(48.85, 2.35, [0, 0]);
  for (let r = -20; r < 20; r++) px.fill(levelOf(40), (Math.round(y!) + r) * EUROPE.width + Math.round(x!) - 20, (Math.round(y!) + r) * EUROPE.width + Math.round(x!) + 20);
  const tile = await tileOf(await pictureOf(EUROPE, px, [[48.85, 2.35]]), 6, 32, 22);
  return tile ? null : "the picture came out empty";
}

/** Whether this server makes pictures of a country at all. */
export const isOn = (src: OwnSourceId) => !process.env.VERCEL && isNamed(src);

/** A page's list may be this old. Until then the pictures of between a loop's steps are asked for, which only the newest ones are. */
const LATE_MS = 30 * 60_000;
/** Whether a loop can have a picture of this time: nobody makes this server fetch others. (They are 28 at most, and KEEP is more.) */
export const canHave = (src: OwnSourceId, time: number, now = trueNow()) =>
  time % STEP_MS === 0 && time <= now && time >= now - BACK_MS - LATE_MS && (time % SOURCES[src].loopMs === 0 || time >= now - LATE_MS);

/** A tile as a PNG; null where it has nothing to show. Rejects when its picture can't be had, or not in time. */
export async function ownTile(src: OwnSourceId, time: number, z: number, x: number, y: number, side: Side | null | undefined = SOURCES[src].side): Promise<Buffer | null> {
  looked(src);
  let late: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<never>((_, no) => (late = setTimeout(() => no(fail("not ready yet")), TILE_WAIT_MS)));
  const picture = await Promise.race([ownPicture(src, time), wait]).finally(() => clearTimeout(late));
  const drawn = s.line.then(() => new Promise<void>((next) => setImmediate(next))).then(() => tileOf(picture, z, x, y, side));
  s.line = drawn.catch(() => {});
  return drawn;
}

/** For the health page: nothing while nobody looks. */
export function ownRadarHealth() {
  const all = OWN_SOURCES.flatMap((src) => {
    const w = s.watched[src];
    const newest = w?.list.times.at(-1);
    return w ? [[src, { newest: newest ? new Date(newest).toISOString() : null, pictures: [...s.pictures.values()].filter((e) => e.src === src).length, cpuMs: s.cpu.length ? Math.round(Math.min(...s.cpu)) : null }] as const] : [];
  });
  return all.length ? Object.fromEntries(all) : undefined;
}

/** For tests. */
export function forgetOwnRadar() {
  for (const w of Object.values(s.watched)) if (w.idle) clearTimeout(w.idle);
  s.watched = {};
  s.pictures.clear();
  s.failed.clear();
  s.wanted.clear();
  s.cpu = [];
  s.bad = [];
  s.trouble = null;
}
