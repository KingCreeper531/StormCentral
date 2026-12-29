"use client";
/**
 * Main-thread side of NEXRAD decoding: a small pool of decode workers, a
 * cache of decoded frames (the sweep and its colours, drawn on the GPU and
 * sampled exactly), and a subscription so frame sources re-render as frames
 * arrive.
 */
import type { DecodedScaleId, ValueScale } from "../scales";
import { volumeName, type VolumeFiles } from "./aws";
import type { TdsMark } from "./derive";
import type { Moment } from "./level2";
import type { Toward } from "./sector";
import { deriveKey, type DecodeRequest, type DecodeResponse, type CutPart, type DeriveSpec, type PartsResponse, type PatternResponse, type TrailResponse, type VolumeResponse } from "./protocol";
import { azimuthIndex, type Sweep } from "./sweep";
import { levelAt } from "./sweep-read";

export interface DecodedFrame {
  key: string;
  /** Its key, or another one once it has changed: the map draws a picture again only under a new name. */
  id: string;
  sweep: Sweep;
  /** RGBA per raw level. */
  colors: Uint8Array;
  cuts: number[];
  /** The sweep ran to its end (a volume still arriving can hold part of one). */
  complete: boolean;
  /** Debris signatures (the derived "tds" product). */
  marks?: TdsMark[];
  /** "running": its winds may still change, since the weather service's own aren't there yet (guide.ts). "none": there are none to compare them with. */
  windCheck?: "running" | "none";
}

export type DecodeJob =
  | { kind: "l3"; url: string; scale: DecodedScaleId }
  /**
   * `site`: the radar's location, for volumes from before 2008 that don't carry it. `dealias`: unfold folded
   * velocities. `derive`: a product worked out from the volume (SRV, NROT, debris) instead of the moment.
   */
  | { kind: "l2"; url: string; moment: Moment; angle: number; scale: DecodedScaleId; site?: { lat: number; lon: number }; dealias?: boolean; derive?: DeriveSpec }
  /** A volume still being scanned, from its real-time chunks so far. */
  | { kind: "l2chunks"; urls: string[]; moment: Moment; angle: number; scale: DecodedScaleId; dealias?: boolean; derive?: DeriveSpec };

type ChunkJob = Extract<DecodeJob, { kind: "l2chunks" }>;

/** What a Level II job makes besides the moment: dealiased, or a derived product. */
const flags = (j: { dealias?: boolean; derive?: DeriveSpec }) => `${j.dealias ? "|da" : ""}${j.derive ? `|${deriveKey(j.derive)}` : ""}`;

/** The same sweep of a live volume, however many chunks have arrived. */
const chunkGroup = (j: ChunkJob) => `l2c|${j.urls[0]}|${j.moment}|${j.angle}|${j.scale}${flags(j)}`;

/** The first complete decode of each live sweep: later chunks don't change it, so it isn't decoded again. */
const settled = new Map<string, ChunkJob>();

/** A live sweep's job: the one that completed it, once one has. */
export const liveJob = (job: ChunkJob): DecodeJob => settled.get(chunkGroup(job)) ?? job;

export const jobKey = (j: DecodeJob) =>
  j.kind === "l3" ? `l3|${j.url}|${j.scale}` : j.kind === "l2" ? `l2|${j.url}|${j.moment}|${j.angle}|${j.scale}${flags(j)}` : `${chunkGroup(j)}|${j.urls.length}`;

type Entry = { state: "pending"; landed: Promise<void> } | { state: "done"; frame: DecodedFrame } | { state: "error"; error: string; cuts?: number[]; at: number };

/** Failed decodes (a dropped download, say) are retried after this long, while a pane shows them. */
const RETRY_MS = 60_000;
/** Tries in all, each a while after the last: a file that keeps failing isn't going to decode. */
const MAX_TRIES = 4;
const tries = new Map<string, number>();
/** With no pane showing decoded radar for this long, the workers and everything decoded (hundreds of megabytes) are let go. */
const REST_MS = 60_000;
/** A decode taking this long (download included) is stuck: the pool is replaced so the rest can go on. */
const JOB_TIMEOUT_MS = 120_000;

/** A loop's other volumes wait for its first one this long at most. */
const FIRST_ALONE_MS = 4_000;
/** And only this long on a connection with room for all of them at once. */
const HEAD_START_MS = 150;
/** There's room when each volume more adds less than this part of the time one takes alone; fewer than ENOUGH side by side don't tell. */
const ROOMY = 1 / 4;
const ENOUGH = 3;
/** With room, even the last of six comes in little more than twice the time one takes alone. The first one taking longer than this many times means there's none anymore. */
const SLOWER = 2.5;
const ROOM_KEY = "stormcentral:radar-room";

const MAX_ENTRIES = 90;
const entries = new Map<string, Entry>();
/** How many panes show each key: those frames are never evicted. */
const held = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version++;
  for (const l of listeners) l();
}

export function subscribeDecoded(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const decodedVersion = () => version;
export const peekDecoded = (key: string) => entries.get(key);

/** Radar and start of a volume, the same for its file and its real-time chunks. */
const scanOf = (url: string) => (/([A-Z]{4}\d{8}_\d{6})/.exec(url) ?? /([A-Z]{4})\/\d+\/(\d{8})-(\d{6})-/.exec(url))?.slice(1).join("").replace("_", "");

/** The same picture made from the real-time chunks, when a volume's file has only just come. */
function fromChunks(job: Extract<DecodeJob, { kind: "l2" }>): DecodedFrame | null {
  const scan = scanOf(job.url);
  for (const live of scan ? settled.values() : []) {
    if (scanOf(live.urls[0]!) !== scan || live.moment !== job.moment || live.angle !== job.angle || live.scale !== job.scale || flags(live) !== flags(job)) continue;
    const e = entries.get(jobKey(live));
    if (e?.state === "done") return e.frame;
  }
  return null;
}

/**
 * A job's decoded frame, once there is one. For a sweep still being scanned
 * whose newest chunks are decoding (or failed to): the last one decoded, so
 * the live frame doesn't blink out each time more of it arrives, nor when the
 * finished volume takes its place.
 */
export function decodedFrame(job: DecodeJob): DecodedFrame | null {
  const e = entries.get(jobKey(job));
  if (e?.state === "done") return e.frame;
  if (job.kind === "l2") return fromChunks(job);
  if (job.kind !== "l2chunks") return null;
  const group = `${chunkGroup(job)}|`;
  let best: DecodedFrame | null = null;
  let most = 0;
  for (const [key, x] of entries) {
    if (x.state !== "done" || !key.startsWith(group)) continue;
    const chunks = Number(key.slice(group.length));
    if (chunks > most) [most, best] = [chunks, x.frame];
  }
  return best;
}

// ── Worker pool ─────────────────────────────────────────────────────────────

let pool: Worker[] | null = null;
let rr = 0;
let nextId = 1;
const waiting = new Map<number, (r: DecodeResponse | VolumeResponse | TrailResponse | PartsResponse | PatternResponse) => void>();
/** Whoever has a wind that may change once more when the weather service's folds come: whether it's still wanted, and how to say it. */
interface Changing<R> {
  wanted: () => boolean;
  /** Not `ok`: it stays as it is. */
  tell: (r: R) => void;
}
const changing = new Map<number, Changing<DecodeResponse & PartsResponse>>();

let rest: ReturnType<typeof setTimeout> | undefined;

/** Nothing decoded is on screen: let it all go unless something is asked for soon. */
function restSoon() {
  clearTimeout(rest);
  if (held.size) return;
  rest = setTimeout(() => {
    if (held.size) return;
    if (waiting.size || [...changing.values()].some((c) => c.wanted())) return restSoon();
    resetPool("Unused");
    entries.clear();
    trails.clear();
    volumes.clear();
    settled.clear();
    tries.clear();
  }, REST_MS);
}

/** Fail everything in flight and drop the workers; the next request starts a fresh pool. */
function resetPool(error: string) {
  for (const [id, resolve] of waiting) resolve({ id, ok: false, error });
  waiting.clear();
  for (const [id, c] of changing) c.tell({ id, ok: false, error, later: true, unchecked: true });
  changing.clear();
  for (const x of pool ?? []) x.terminate();
  pool = null;
  homes.clear();
}

function workers(): Worker[] {
  if (pool) return pool;
  const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 2) : 2;
  const size = Math.max(1, Math.min(3, cores - 1));
  pool = Array.from({ length: size }, () => {
    // A classic worker: Turbopack's worker bootstrap loads its chunks with importScripts.
    const w = new Worker(new URL("./decode.worker.ts", import.meta.url));
    w.onmessage = (e: MessageEvent<DecodeResponse | VolumeResponse | TrailResponse | PartsResponse | PatternResponse>) => {
      const { id } = e.data;
      if ("later" in e.data && e.data.later) changing.get(id)?.tell(e.data as DecodeResponse & PartsResponse);
      else waiting.get(id)?.(e.data);
      waiting.delete(id);
      if (!("more" in e.data && e.data.more)) changing.delete(id);
    };
    // A worker that can't start (or crashes, out of memory say) fails what's in flight; those are retried later.
    w.onerror = (e) => {
      e.preventDefault();
      resetPool(e.message || "Decoder failed");
    };
    return w;
  });
  return pool;
}

/** Which worker has a volume: the next in turn takes a new one, and gets everything that's asked about it later. */
const homes = new Map<string, number>();
const MAX_HOMES = 300;

function homeOf(volume: string): number {
  const at = homes.get(volume) ?? rr++;
  homes.delete(volume);
  homes.set(volume, at);
  while (homes.size > MAX_HOMES) homes.delete(homes.keys().next().value!);
  return at;
}

/** Send to a worker: the next in turn, or the one that has the `volume` already, so nothing is downloaded or unpacked twice. The arrays in `moved` go there without a copy. */
function post<R>(req: DecodeRequest, volume?: string, moved: Transferable[] = []): Promise<R> {
  const id = req.id;
  return new Promise((resolve) => {
    const timer = setTimeout(() => waiting.has(id) && resetPool("Decoder timed out"), JOB_TIMEOUT_MS);
    clearTimeout(rest);
    waiting.set(id, (r) => {
      clearTimeout(timer);
      resolve(r as R);
      restSoon();
    });
    const ws = workers();
    ws[(volume ? homeOf(volume) : rr++) % ws.length]!.postMessage(req, moved);
  });
}

const volumeOf = (job: DecodeJob) => (job.kind === "l3" ? undefined : job.kind === "l2" ? job.url : job.urls[0]);

/** What an answer says about its winds. */
export const checkOf = (r: { more?: boolean; unchecked?: boolean }): Pick<DecodedFrame, "windCheck"> => (r.more ? { windCheck: "running" } : r.unchecked ? { windCheck: "none" } : {});

/** Everything from one volume goes to one worker, which downloads and unpacks it once for all of it. */
function run(job: DecodeJob, patient: boolean, changed: Changing<DecodeResponse>) {
  const id = nextId++;
  changing.set(id, changed);
  return post<DecodeResponse>({ ...job, id, ...(patient && { patient }) } as DecodeRequest, volumeOf(job));
}

/**
 * Past MAX_ENTRIES, drop the least recently used frames no pane shows. Not
 * one on screen (it would vanish for good), nor a decode in flight (its
 * result would be thrown away).
 */
function evict() {
  for (const [key, e] of entries) {
    if (entries.size <= MAX_ENTRIES) return;
    if (e.state !== "pending" && !held.has(key)) entries.delete(key);
  }
}

/** Used just now: the last to be dropped. */
function touch(key: string) {
  const e = entries.get(key);
  if (!e) return;
  entries.delete(key);
  entries.set(key, e);
}

/**
 * Decode (once) and cache; listeners are notified when it lands, and once more when the weather service's folds change
 * a velocity picture after that. `patient`: nobody looks at it yet, so it may wait for those.
 */
export function requestDecode(job: DecodeJob, patient = false): void {
  const key = jobKey(job);
  const hit = entries.get(key);
  if (hit?.state === "error" && Date.now() - hit.at > RETRY_MS) entries.delete(key);
  else if (hit) return touch(key);
  const frameOf = (r: Extract<DecodeResponse, { ok: true }>, id: string): DecodedFrame => ({ key, id, sweep: r.sweep, colors: r.colors, cuts: r.cuts, complete: r.complete, ...(r.marks && { marks: r.marks }), ...checkOf(r) });
  const changed = (r: DecodeResponse) => {
    const e = entries.get(key);
    if (e?.state !== "done") return;
    entries.set(key, { state: "done", frame: r.ok ? frameOf(r, `${key}|guided`) : { ...e.frame, windCheck: checkOf(r).windCheck } });
    notify();
  };
  const landed = run(job, patient, { wanted: () => held.has(key), tell: changed }).then((r) => {
    // A scan under way that hasn't got to this tilt yet has no picture: the one before it is the newest then.
    letGo(key, job.kind === "l2chunks" && !r.ok && !!r.cuts?.length);
    if (!entries.has(key)) return;
    if (r.ok) {
      entries.set(key, { state: "done", frame: frameOf(r, key) });
      tries.delete(key);
    } else {
      entries.set(key, { state: "error", error: r.error, cuts: r.cuts, at: Date.now() });
      // `cuts` with an error means the volume was read and doesn't have this tilt: asking again won't change that.
      if (!r.cuts?.length) retryLater(job, key);
    }
    if (job.kind === "l2chunks") {
      const group = chunkGroup(job);
      if (r.ok && r.complete && !settled.has(group)) {
        settled.set(group, job);
        while (settled.size > 60) settled.delete(settled.keys().next().value!);
      }
      // Not when it failed: the earlier decode stands in for it (decodedFrame).
      if (r.ok) retire(job);
    }
    notify();
  });
  entries.set(key, { state: "pending", landed });
  evict();
}

/** Volumes that wait for a loop's first one: its key, what to ask for then, and all of the loop but the first. */
const queued = new Map<string, { job: DecodeJob; behind: string; rest: readonly DecodeJob[] }>();

/** The turn of those that waited for `first`, except the ones no pane shows anymore. When it turned out to have `nothing` to show, they wait for the newest of the rest, unless that's there already. */
function letGo(first: string, nothing = false) {
  const next: DecodeJob[] = [];
  const loops = new Set<readonly DecodeJob[]>();
  for (const [key, { job, behind, rest }] of queued) {
    if (behind !== first) continue;
    queued.delete(key);
    if (!held.has(key)) continue;
    next.unshift(job);
    loops.add(rest);
  }
  if (!next.length) return;
  if (nothing) for (const rest of loops) requestLoop(rest.filter((j) => held.has(jobKey(j))));
  else requestLoop(next, next.length - 1, false);
  touch(first);
}

/**
 * Decode a loop's frames, the one people look at (`first`) before the others.
 * All at once, the volumes share the connection and arrive together at the
 * end: six of them take 6 s at 10 Mbit/s, one takes 1 s. So the first has the
 * connection to itself, and the others follow when it's there, or after a
 * short head start on a connection that has room for all of them (`room`). By
 * then a pane may show something else, and they're never downloaded.
 */
function requestLoop(jobs: readonly DecodeJob[], first = jobs.length - 1, ahead = true) {
  const job = jobs[first];
  if (!job) return;
  const key = jobKey(job);
  const asked = Date.now();
  // Whether every volume is downloaded from its beginning now, and nothing else is.
  const tells = !waiting.size && jobs.every((j) => j.kind !== "l3" && !homes.has(volumeOf(j)!));
  // The finished volume of a scan that's on screen already: that picture has the weather service's folds, so this one waits for them.
  requestDecode(job, !ahead || (job.kind === "l2" && !!decodedFrame(job)));
  // Level III files are small.
  const wait = ahead && job.kind !== "l3" && entries.get(key)?.state === "pending";
  const others = jobs.filter((_, i) => i !== first);
  for (const other of [...others].reverse()) {
    const k = jobKey(other);
    queued.delete(k);
    if (wait && !entries.has(k)) queued.set(k, { job: other, behind: key, rest: others });
    else requestDecode(other, true);
  }
  if (wait) setTimeout(() => letGo(key), room() ? HEAD_START_MS : FIRST_ALONE_MS);
  if (wait && tells) void learn(key, others.map(jobKey), asked);
  // When there are too many, the oldest go first.
  for (const j of jobs) touch(jobKey(j));
}

/** How long a loop's first volume took by itself, on a connection that had room for all the others at once. Null: it hadn't, or nobody knows yet. */
let known: number | null | undefined;

/** From this visit, or the last one. */
function room(): number | null {
  if (known === undefined) {
    try {
      known = Number(localStorage.getItem(ROOM_KEY)) || null;
    } catch {
      known = null;
    }
  }
  return known;
}

function setRoom(ms: number | null) {
  known = ms;
  try {
    if (ms) localStorage.setItem(ROOM_KEY, String(ms));
    else localStorage.removeItem(ROOM_KEY);
  } catch {
    // Private mode, or full: it's found out again next time.
  }
}

/**
 * Finds out from a new loop whether the connection has room for all its
 * volumes at once. How soon the first one comes doesn't tell: far from NOAA's
 * servers it takes long on a fast connection too. What tells is how much
 * longer the others then take together than it did alone. On a full connection
 * five take three to four times as long, and the wait was worth it. With room
 * to spare they take hardly longer, and all it did was delay them. Around one
 * and a half to two times (measured at 10 to 300 Mbit/s, 40 to 150 ms away) the
 * loop loses about what its first picture gains, so that counts as room too:
 * for five, ROOMY makes it twice as long.
 */
async function learn(first: string, others: string[], asked: number) {
  const landing = (k: string) => {
    const e = entries.get(k);
    return e?.state === "pending" ? e.landed : undefined;
  };
  const done = (k: string) => entries.get(k)?.state === "done";
  await landing(first);
  if (!done(first)) return;
  const one = Date.now() - asked;
  const before = room();
  if (before) {
    // It had only a head start, so this doesn't tell how long one takes alone. But so much longer is a change.
    if (one > SLOWER * before) setRoom(null);
    return;
  }
  const together = others.filter(landing);
  if (one >= FIRST_ALONE_MS || together.length < ENOUGH) return;
  await Promise.all(together.map(landing));
  if (together.every(done) && Date.now() - asked - one < one * (1 + (together.length - 1) * ROOMY)) setRoom(one);
}

/** Try a failed decode again while a pane still shows it (a past loop's list never changes, so nothing else would ask). */
function retryLater(job: DecodeJob, key: string) {
  const n = (tries.get(key) ?? 1) + 1;
  if (n > MAX_TRIES) return;
  tries.set(key, n);
  while (tries.size > 200) tries.delete(tries.keys().next().value!);
  setTimeout(
    () => {
      if (held.has(key) && entries.get(key)?.state === "error") requestDecode(job);
    },
    RETRY_MS * (n - 1) + 500,
  );
}

/**
 * Decode these jobs and keep them while a pane shows them; returns the
 * release. The cache stays bounded: the panes' frames, plus up to
 * MAX_ENTRIES in all. `first`: the job whose picture is wanted before the
 * others', the last (newest) one unless told otherwise.
 */
export function holdDecodes(jobs: readonly DecodeJob[], first?: number): () => void {
  const keys = jobs.map(jobKey);
  for (const k of keys) held.set(k, (held.get(k) ?? 0) + 1);
  if (keys.length) clearTimeout(rest);
  requestLoop(jobs, first);
  // Released frames go at the next decode, not now: a pane lets go of its old list just before holding the new one,
  // which mostly has the same frames.
  return () => {
    for (const k of keys) {
      const n = (held.get(k) ?? 1) - 1;
      if (n > 0) held.set(k, n);
      else held.delete(k);
    }
    restSoon();
  };
}

/**
 * A live sweep is decoded again as chunks arrive; the earlier, partial
 * decodes are dropped once the map has had time to swap in the new one.
 */
function retire(job: ChunkJob) {
  const group = `${chunkGroup(job)}|`;
  const keep = settled.get(chunkGroup(job));
  const kept = keep ? jobKey(keep) : null;
  const stale = [...entries.keys()].filter((k) => k !== kept && k.startsWith(group) && Number(k.slice(group.length)) < job.urls.length);
  if (!stale.length) return;
  setTimeout(() => {
    for (const k of stale) entries.delete(k);
  }, 20_000);
}

/** Azimuth lookups for sampling, built once per sweep (whatever colour table shows it). */
const azLuts = new WeakMap<Sweep, Int32Array>();

/** Exact raw value under a point of a decoded frame's sweep, or null outside it / no data. */
export function decodedValueAt(sweep: Sweep, lat: number, lon: number): { value: number | null; special: string | null } | null {
  let lut = azLuts.get(sweep);
  if (!lut) azLuts.set(sweep, (lut = azimuthIndex(sweep)));
  const lvl = levelAt(sweep, lat, lon, lut);
  if (lvl < 0) return null;
  const sp = sweep.special.find((s) => s.level === lvl);
  if (sp) return { value: null, special: sp.label };
  const v = sweep.table[lvl];
  return { value: v == null || Number.isNaN(v) ? null : v, special: null };
}

// ── Max value trails ────────────────────────────────────────────────────────

/** Recent trails by the frames and colours they were made from. */
const trails = new Map<string, { made: boolean; answer: Promise<{ sweeps: Sweep[]; colors: Uint8Array[] } | null> }>();
const MAX_TRAILS = 6;
/** Whether a trail is made and still here: asking for it is no more work. */
export const hasTrail = (id: string) => !!trails.get(id)?.made;

/**
 * Max value trails (trail.ts) of a loop's sweeps, oldest first, coloured on
 * `scale`: worked out once per set of frames (`id`), in a worker. Null if it
 * failed.
 */
export function maxTrailSweeps(id: string, sweeps: Sweep[], signed: boolean, scale: ValueScale & { clearBelow?: boolean }): Promise<{ sweeps: Sweep[]; colors: Uint8Array[] } | null> {
  const kept = trails.get(id);
  if (kept) {
    trails.delete(id);
    trails.set(id, kept);
    return kept.answer;
  }
  const answer = copiesOf(sweeps)
    .then((copies) => post<TrailResponse>({ id: nextId++, kind: "trail", sweeps: copies, signed, scale }, undefined, copies.map((s) => s.data.buffer)))
    .then((r) => (r.ok ? { sweeps: r.sweeps, colors: r.colors } : null))
    // No memory for the copies, say.
    .catch(() => null);
  const trail = { made: false, answer };
  answer.then((r) => (r ? (trail.made = true) : trails.delete(id)));
  trails.set(id, trail);
  while (trails.size > MAX_TRAILS) trails.delete(trails.keys().next().value!);
  return answer;
}

/** Copies of the sweeps' gates to hand over, one sweep at a time: twenty of them are 26 MB, and copying it in one go held the page up. */
async function copiesOf(sweeps: readonly Sweep[]): Promise<Sweep[]> {
  const copies: Sweep[] = [];
  for (const s of sweeps) {
    if (copies.length) await nextTask();
    copies.push({ ...s, data: s.data.slice() });
  }
  return copies;
}

/** Lets the page do what it has to in between. (A timer of 0 ms takes 4 ms when it follows others.) */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });

// ── Several parts of one cut (radar layers) ─────────────────────────────────

/**
 * Several parts of the cut at `angle`. Nothing is kept here: they belong to whoever asked. With `more` in the answer,
 * the wind in it may still change: `changed` then gets all of them once more, or hears that they stay as they are.
 * `patient`: nobody looks at this scan yet, so it may wait a moment for that.
 */
export function decodeParts(files: VolumeFiles, angle: number, parts: CutPart[], site?: { lat: number; lon: number }, changed?: Changing<PartsResponse>, patient = false): Promise<PartsResponse> {
  const live = "urls" in files;
  const urls = live ? files.urls : [files.url];
  const id = nextId++;
  if (changed) changing.set(id, changed);
  return post<PartsResponse>({ id, kind: "l2parts", urls, live, angle, parts, site, ...(patient && { patient }) }, urls[0]);
}

/** The number of the pattern a volume is scanned in (null: it doesn't say). Loads only its beginning, which `decodeVolume` then goes on from. */
export async function scanPattern(files: VolumeFiles): Promise<number | null> {
  const live = "urls" in files;
  const urls = live ? files.urls : [files.url];
  const r = await post<PatternResponse>({ id: nextId++, kind: "l2pattern", urls, live }, urls[0]);
  if (!r.ok) throw new Error(r.error);
  return r.vcp;
}

// ── Whole volumes (the 3D view) ─────────────────────────────────────────────

export interface DecodedVolume {
  url: string;
  /** One sweep per elevation angle, lowest first. */
  sweeps: Sweep[];
  complete: boolean;
}

/** The last few moments decoded whole: up to ten megabytes each, so not many (the wind from two radars needs four). */
const volumes = new Map<string, Promise<DecodedVolume>>();
const MAX_VOLUMES = 4;

/** Every cut of `moment` in a finished Level II volume, decoded once (failures aren't kept, so a retry decodes again). `also`: the moment that's probably asked for next. */
export function decodeVolume(files: VolumeFiles, moment: Moment, site?: { lat: number; lon: number; heightM?: number }, toward?: Toward, also?: Moment): Promise<DecodedVolume> {
  const url = volumeName(files);
  const key = `${url}|${moment}${toward ? `|${toward.az.toFixed(1)} ${toward.half.toFixed(1)}` : ""}`;
  let p = volumes.get(key);
  if (p) {
    volumes.delete(key);
    volumes.set(key, p);
    return p;
  }
  p = post<VolumeResponse>({ id: nextId++, kind: "l2volume", urls: "urls" in files ? files.urls : [url], live: "urls" in files, moment, site, toward, also }, url).then((r) => {
    if (!r.ok) throw new Error(r.error);
    return { url, sweeps: r.sweeps, complete: r.complete };
  });
  p.catch(() => volumes.delete(key));
  volumes.set(key, p);
  while (volumes.size > MAX_VOLUMES) volumes.delete(volumes.keys().next().value!);
  return p;
}
