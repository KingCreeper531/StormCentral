"use client";
/**
 * The page's side of radar layers. A `LayerView` is one layer on one map: it's
 * told the code, the scans of the loop and what's around them, and keeps the
 * pictures up to date:
 *
 *     const view = new LayerView();
 *     const stop = view.subscribe(() => draw(view.getState()));   // or useSyncExternalStore
 *     view.show({ code, volumes, count: 10, angle: 0.5 });        // again whenever something changed
 *     view.close();
 *
 * The scans are decoded by the pool that all decoded radar uses (nexrad/
 * client.ts) and handed on to the layer worker, which keeps them while a view
 * shows them. So a change of the code only paints again: nothing is downloaded
 * or decoded twice. That worker does one thing at a time, the picture that's
 * being looked at first, and it's replaced when it doesn't answer.
 */
import { decodeParts, type VolumeFiles } from "../nexrad/client";
import type { CutPart } from "../nexrad/protocol";
import type { SrvMotion } from "../nexrad/srv";
import { azimuthIndex, levelAt } from "../nexrad/sweep";
import { pictureLevel, type LayerInfo, type LayerPicture, type Mistake } from "./model";
import type { LayerRequest, LayerResponse, NoPicture } from "./protocol";

/** One scan of the loop. */
export interface LayerVolume {
  /** Tells it from others, for as long as it's the same scan (its file, or the first chunk of one still coming in). */
  id: string;
  time: number;
  files: VolumeFiles;
}

export interface LayerInput {
  code: string;
  /** The loop's scans, oldest first. One more than `count` gives the first picture a scan before it. */
  volumes: readonly LayerVolume[];
  /** How many of them to paint: the newest. */
  count: number;
  /** The tilt, degrees. */
  angle: number;
  /** The scan that's on screen, painted first (else the newest). */
  first?: string | null;
  /** The radar's place, for old volumes that don't say it. */
  site?: { lat: number; lon: number };
  /** The place that `from_place` measures from. It stays on the device. */
  place?: { lat: number; lon: number } | null;
  /** The storm's motion, as the storm-relative products have it. */
  motion?: SrvMotion | null;
}

export interface LayerFrame {
  /** The volume's. */
  id: string;
  time: number;
  picture: LayerPicture;
  /** The scan ran to its end. */
  complete: boolean;
  /** Still from the code before: its new picture is on the way. */
  old: boolean;
}

export type LayerProblem =
  /** This browser can't run layers (no WebAssembly, or it's switched off). */
  | "unsupported"
  /** The layer was stopped: it takes too long, or too much memory. */
  | "slow"
  | "memory"
  /** None of the scans has this tilt. */
  | "no-tilt"
  /** The scans can't be loaded. */
  | "no-scans"
  /** Something of ours broke. */
  | "failed";

export interface LayerState {
  /** The layer that the pictures (and so the legend) are from. */
  info: LayerInfo | null;
  /** Oldest first. */
  frames: readonly LayerFrame[];
  /** What's wrong in the newest code. The pictures stay those of the last code that was fine. */
  mistakes: readonly Mistake[];
  problem: LayerProblem | null;
  /** Pictures still to come. */
  waiting: number;
  /** The tilts these scans have, degrees. */
  tilts: readonly number[];
}

const EMPTY: LayerState = { info: null, frames: [], mistakes: [], problem: null, waiting: 0, tilts: [] };

/** Whether this browser can run layers: WebAssembly is there, and the page's rules allow it. */
let able: boolean | undefined;
export function layersSupported(): boolean {
  if (able !== undefined || typeof window === "undefined") return able ?? false;
  try {
    able = typeof Worker === "function" && !!new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])));
  } catch {
    able = false;
  }
  return able;
}

const azimuths = new WeakMap<LayerPicture, Int32Array>();

/** What a picture shows at a place: which rule (its place in `info.rules`), that there's no data to tell, or nothing (null). */
export function layerAt(picture: LayerPicture, lat: number, lon: number): { rule: number } | "no-data" | null {
  let lut = azimuths.get(picture);
  if (!lut) azimuths.set(picture, (lut = azimuthIndex(picture.sweep)));
  return pictureLevel(levelAt(picture.sweep, lat, lon, lut));
}

// ── The worker ──────────────────────────────────────────────────────────────

/** Starting it includes downloading it. */
const START_MS = 45_000;
/** A job that takes this long is stuck: a layer's own work is limited to far less (compile.ts). */
const JOB_MS = 12_000;
/** With no layer on a map for this long, the worker and its scans are let go. */
const REST_MS = 60_000;

let worker: Worker | null = null;
let started: Promise<boolean> | null = null;
let nextId = 1;
const waiting = new Map<number, (r: LayerResponse) => void>();

/** Stops the worker; `why` is the answer to what it was asked. */
function letGo(why: NoPicture) {
  worker?.terminate();
  worker = null;
  started = null;
  const unanswered = [...waiting];
  waiting.clear();
  for (const [id, answer] of unanswered) answer({ id, kind: "no", why });
  // Its scans went with it.
  scans.clear();
}

/** The worker, once it runs; null when it can't. */
async function running(): Promise<Worker | null> {
  if (!worker) {
    // A classic worker: Turbopack's worker bootstrap loads its chunks with importScripts.
    const w = (worker = new Worker(new URL("./layer.worker.ts", import.meta.url)));
    started = new Promise((resolve) => {
      const timer = setTimeout(() => worker === w && letGo("failed"), START_MS);
      waiting.set(0, (r) => {
        clearTimeout(timer);
        resolve(r.kind === "done");
      });
    });
    w.onmessage = (e: MessageEvent<LayerResponse>) => {
      const answer = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      answer?.(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault();
      if (worker === w) letGo("failed");
    };
  }
  return (await started) ? worker : null;
}

type Bare<T> = T extends unknown ? Omit<T, "id"> : never;

async function ask(req: Bare<LayerRequest>, transfer: Transferable[] = []): Promise<LayerResponse> {
  const w = await running();
  const id = nextId++;
  if (!w) return { id, kind: "no", why: "failed" };
  return new Promise((resolve) => {
    const timer = setTimeout(() => worker === w && letGo("slow"), JOB_MS);
    waiting.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    w.postMessage({ ...req, id }, transfer);
  });
}

/** Jobs waiting for their turn, and whether one is being done. */
const line: { rank: number; go: () => void }[] = [];
let busy = false;

/** One job at a time, the lowest `rank` first, so that what's looked at doesn't wait and a stuck one is told from a full line. */
async function inTurn<T>(rank: number, job: () => Promise<T>): Promise<T> {
  if (busy) await new Promise<void>((go) => line.push({ rank, go }));
  busy = true;
  try {
    return await job();
  } finally {
    const next = line.reduce<number>((best, x, i) => (best < 0 || x.rank < line[best]!.rank ? i : best), -1);
    if (next >= 0) line.splice(next, 1)[0]!.go();
    else busy = false;
  }
}

/** What some code says, or its mistakes; null when there's no worker to ask. */
const known = new Map<string, { info: LayerInfo | null; mistakes: Mistake[] }>();
export async function readLayer(code: string): Promise<{ info: LayerInfo | null; mistakes: Mistake[] } | null> {
  const found = known.get(code);
  if (found) return found;
  if (!layersSupported()) return null;
  const r = await inTurn(-1, () => ask({ kind: "read", code }));
  restSoon();
  if (r.kind !== "read") return null;
  const answer = { info: r.info, mistakes: r.mistakes };
  known.set(code, answer);
  while (known.size > 30) known.delete(known.keys().next().value!);
  return answer;
}

// ── The scans it has ────────────────────────────────────────────────────────

interface Kept {
  parts: Set<CutPart>;
  /** How much of it had arrived: 1 for a file, the number of chunks for one still coming in. */
  size: number;
  complete: boolean;
  tilts: number[];
  /** Null: the volume doesn't have this tilt. */
  there: boolean;
}
interface Scan {
  kept: Kept | null;
  /** The last thing being done about it: one after the other. */
  doing: Promise<Kept | null>;
}
const scans = new Map<string, Scan>();
/** How many views show each. */
const held = new Map<string, number>();
const views = new Set<object>();

const keyOf = (v: LayerVolume, angle: number) => `${v.id}|${angle}`;
const sizeOf = (v: LayerVolume) => ("urls" in v.files ? v.files.urls.length : 1);

/** Sees to it that the worker has these parts of a scan, as much of it as there is. Null when it couldn't be loaded. */
function bring(v: LayerVolume, angle: number, parts: readonly CutPart[], site?: { lat: number; lon: number }): Promise<Kept | null> {
  const key = keyOf(v, angle);
  let scan = scans.get(key);
  if (!scan) scans.set(key, (scan = { kept: null, doing: Promise.resolve(null) }));
  const s = scan;
  return (s.doing = s.doing.then(async () => {
    const have = s.kept;
    const grown = !!have && !have.complete && sizeOf(v) > have.size;
    if (have && !grown && (!have.there || parts.every((p) => have.parts.has(p)))) return have;
    const wanted = [...new Set([...(have?.parts ?? []), ...parts])];
    const r = await decodeParts(v.files, angle, wanted, site);
    // Gone with its worker, or let go, in the meantime.
    if (!r.ok || scans.get(key) !== s) return grown ? have : null;
    const { cut } = r;
    if (cut) {
      const sweeps = [cut.REF, cut.VEL, cut.RHO, cut.ZDR].filter((x) => !!x);
      const buffers = [...sweeps.flatMap((x) => [x.data.buffer, x.azStart.buffer, x.azWidth.buffer, x.table.buffer, ...(x.nyquist ? [x.nyquist.buffer] : [])]), ...(cut.ROT ? [cut.ROT.buffer] : [])];
      if ((await ask({ kind: "keep", scan: key, cut }, buffers as Transferable[])).kind !== "done") return null;
    }
    return (s.kept = { parts: new Set(wanted), size: sizeOf(v), complete: r.complete, tilts: r.cuts, there: !!cut });
  }).catch(() => null));
}

let rest: ReturnType<typeof setTimeout> | undefined;
function restSoon() {
  clearTimeout(rest);
  rest = setTimeout(() => {
    if (!views.size) letGo("failed");
  }, REST_MS);
}

/** Scans no view shows anymore go. */
function tidy() {
  const gone = [...scans.keys()].filter((k) => !held.has(k));
  if (!gone.length) return;
  for (const k of gone) scans.delete(k);
  if (worker) void ask({ kind: "drop", scans: gone });
}

/** Another layer that takes this one's place on the map, or this one again, starts from the same scans. */
const TIDY_MS = 2000;
let tidying: ReturnType<typeof setTimeout> | undefined;
function tidySoon() {
  clearTimeout(tidying);
  tidying = setTimeout(tidy, TIDY_MS);
}

// ── A layer on a map ────────────────────────────────────────────────────────

/** Scans that couldn't be loaded are tried again after this long, a few times. */
const AGAIN_MS = 60_000;
const MOST_TRIES = 4;

export class LayerView {
  private state = EMPTY;
  private readonly listeners = new Set<() => void>();
  private input: LayerInput | null = null;
  /** Counts what it was told to show: older work stops when there's something newer. */
  private turn = 0;
  private holds: string[] = [];
  /** The newest picture of each scan, and what it was painted from. */
  private pictures = new Map<string, { frame: LayerFrame; from: string }>();
  private again: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  /** What to show from now on. Cheap when nothing changed, so it can be called with every render. */
  show(input: LayerInput) {
    const motion = input.motion && { towardDeg: Math.round(input.motion.towardDeg) % 360, speedKt: Math.round(input.motion.speedKt) };
    const next = { ...input, motion };
    // Looking at another scan of the loop changes no picture.
    const same = !!this.input && JSON.stringify({ ...next, first: 0 }) === JSON.stringify({ ...this.input, first: 0 });
    this.input = next;
    if (same) return;
    views.add(this);
    this.tries = 0;
    void this.work();
  }

  close() {
    this.turn++;
    clearTimeout(this.again);
    this.input = null;
    this.pictures.clear();
    this.hold([]);
    views.delete(this);
    this.tell(EMPTY);
    tidySoon();
    restSoon();
  }

  private tell(change: Partial<LayerState>) {
    this.state = { ...this.state, ...change };
    for (const l of this.listeners) l();
  }

  private hold(keys: string[]) {
    for (const k of keys) held.set(k, (held.get(k) ?? 0) + 1);
    for (const k of this.holds) {
      const n = held.get(k)! - 1;
      if (n) held.set(k, n);
      else held.delete(k);
    }
    this.holds = keys;
  }

  private async work() {
    const turn = ++this.turn;
    const stale = () => turn !== this.turn;
    clearTimeout(this.again);
    const input = this.input!;
    if (!layersSupported()) return this.tell({ problem: "unsupported", waiting: 0 });

    const read = await readLayer(input.code);
    if (stale()) return;
    if (!read) return this.tell({ problem: "failed", waiting: 0 });
    const { info, mistakes } = read;
    if (!info) return this.tell({ mistakes, problem: null, waiting: 0 });

    const { volumes, angle } = input;
    const from = Math.max(0, volumes.length - input.count);
    const shown = volumes.slice(from).map((v, i) => ({ v, before: info.before ? (volumes[from + i - 1] ?? null) : null }));
    this.hold([...new Set(shown.flatMap(({ v, before }) => [v, ...(before ? [before] : [])]).map((v) => keyOf(v, angle)))]);
    tidy();
    const ids = new Set(shown.map(({ v }) => keyOf(v, angle)));
    for (const k of this.pictures.keys()) if (!ids.has(k)) this.pictures.delete(k);

    let left = shown.length;
    let problem: LayerProblem | null = null;
    let failed = 0;
    let missing = 0;
    const tilts = new Set<number>();
    const place = info.place ? (input.place ?? null) : null;
    const motion = info.motion || info.before ? (input.motion ?? null) : null;
    const report = () => {
      const pictures = shown.flatMap(({ v }) => this.pictures.get(keyOf(v, angle)) ?? []);
      const fresh = pictures.some((p) => !p.frame.old);
      this.tell({
        // The legend changes with the first new picture, not before it.
        info: fresh || !pictures.length ? info : this.state.info,
        frames: pictures.map((p) => p.frame),
        mistakes,
        waiting: left,
        problem: problem ?? (left || pictures.length ? null : failed ? "no-scans" : missing ? "no-tilt" : null),
        tilts: tilts.size ? [...tilts].sort((a, b) => a - b) : this.state.tilts,
      });
    };
    const age = (p: { frame: LayerFrame; from: string }, old: boolean) => {
      if (p.frame.old !== old) p.frame = { ...p.frame, old };
    };
    for (const p of this.pictures.values()) age(p, !p.from.startsWith(`${input.code}\n`));
    report();

    const paint = async ({ v, before }: (typeof shown)[number], i: number): Promise<void> => {
      const key = keyOf(v, angle);
      const [scan, then] = await Promise.all([bring(v, angle, info.parts, input.site), before && bring(before, angle, info.parts, input.site)]);
      if (stale() || problem) return;
      for (const t of scan?.tilts ?? []) tilts.add(Math.round(t * 10) / 10);
      if (!scan) return void failed++;
      if (!scan.there) return void missing++;
      const made = `${input.code}\n${JSON.stringify([scan.size, before && then?.there ? [keyOf(before, angle), then.size] : null, place, motion])}`;
      const have = this.pictures.get(key);
      if (have?.from === made) return;
      const rank = v.id === this.input?.first ? 0 : shown.length - i;
      const r = await inTurn(rank, async () => {
        if (stale() || problem) return null;
        const answer = await ask({ kind: "paint", code: input.code, scan: key, before: before && then?.there ? keyOf(before, angle) : null, place, motion });
        // Said before the next one's turn: a layer that's too slow for one scan needn't try the others.
        if (answer.kind === "no" && answer.why !== "gone") problem = answer.why === "slow" || answer.why === "memory" ? answer.why : "failed";
        return answer;
      });
      if (!r || stale()) return;
      if (r.kind === "paint") this.pictures.set(key, { frame: { id: v.id, time: v.time, picture: r.picture, complete: scan.complete, old: false }, from: made });
      // The scan went with a worker that was replaced: it's loaded again.
      else if (r.kind === "no" && r.why === "gone") failed++;
    };
    // The newest first: its download starts first too.
    await Promise.all(shown.map((x, i) => [x, i] as const).reverse().map(async ([x, i]) => {
      await paint(x, i);
      if (stale()) return;
      left--;
      report();
    }));
    if (stale()) return;
    restSoon();
    if (failed && !problem && ++this.tries < MOST_TRIES) this.again = setTimeout(() => void this.work(), AGAIN_MS * this.tries);
  }
}
