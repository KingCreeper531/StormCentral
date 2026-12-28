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
import type { VolumeFiles } from "../nexrad/aws";
import { checkOf, decodeParts } from "../nexrad/client";
import type { CutPart, CutParts, PartsResponse } from "../nexrad/protocol";
import type { SrvMotion } from "../nexrad/srv";
import { azimuthIndex } from "../nexrad/sweep";
import { levelAt } from "../nexrad/sweep-read";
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
  /** The layer it was painted from, and so what its colors mean. */
  info: LayerInfo;
  /** All that the layer reads of the scan has come, or won't come anymore. */
  complete: boolean;
  /** Still from the code before: its new picture is on the way. */
  old: boolean;
  /** Whether the wind it reads is still being compared, or can't be (`DecodedFrame.windCheck`). */
  windCheck?: "running" | "none";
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
  /** What the newest code that was fine says. A picture has the one that it's from. */
  info: LayerInfo | null;
  /** Oldest first. */
  frames: readonly LayerFrame[];
  /** What's wrong in the newest code. The pictures stay those of the last code that was fine. */
  mistakes: readonly Mistake[];
  problem: LayerProblem | null;
  /** Pictures still to come. */
  waiting: number;
  /** Scans of the loop that couldn't be loaded, so they aren't in it. They're asked for again. */
  failed: number;
  /** The tilts these scans have, degrees. */
  tilts: readonly number[];
}

const EMPTY: LayerState = { info: null, frames: [], mistakes: [], problem: null, waiting: 0, failed: 0, tilts: [] };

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
export function layerAt(picture: LayerPicture, lat: number, lon: number): ReturnType<typeof pictureLevel> {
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

/** The code that the worker is busy with. */
let trying: string | null = null;

/** Stops a worker that got stuck or broke down, and remembers the code it had. */
function giveUp(why: "slow" | "failed") {
  if (trying !== null) remember(trying, { info: null, mistakes: [], stopped: why });
  letGo(why);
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
      if (worker === w) giveUp("failed");
    };
  }
  return (await started) ? worker : null;
}

type Bare<T> = T extends unknown ? Omit<T, "id"> : never;

async function ask(req: Bare<LayerRequest>, transfer: Transferable[] = []): Promise<LayerResponse> {
  const w = await running();
  const id = nextId++;
  if (!w) return { id, kind: "no", why: "failed" };
  const code = "code" in req ? req.code : null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => worker === w && giveUp("slow"), JOB_MS);
    waiting.set(id, (r) => {
      clearTimeout(timer);
      if (code !== null) trying = null;
      resolve(r);
    });
    if (code !== null) trying = code;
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

/** What some code says, or its mistakes, or why it was stopped before it said anything. */
export interface ReadCode {
  info: LayerInfo | null;
  mistakes: Mistake[];
  stopped?: "slow" | "memory" | "failed";
}
/**
 * Also code that was stopped: several panels ask for the same, and new scans keep coming, so it would keep this
 * computer busy without end. It has another chance after a while, since the computer may have been asleep.
 */
const known = new Map<string, ReadCode & { until?: number }>();
const FORGET_MS = 5 * 60_000;

function remember(code: string, answer: ReadCode): ReadCode {
  known.set(code, answer.stopped ? { ...answer, until: Date.now() + FORGET_MS } : answer);
  while (known.size > 30) known.delete(known.keys().next().value!);
  return answer;
}

/** Reads some code; null when there's no worker to ask. */
export async function readLayer(code: string): Promise<ReadCode | null> {
  const found = () => {
    const k = known.get(code);
    return k && !(k.until! < Date.now()) ? k : null;
  };
  if (found()) return found();
  if (!layersSupported()) return null;
  // Someone else may have asked the same while this waited.
  const answer = await inTurn(-1, async () => {
    const had = found();
    if (had) return had;
    const r = await ask({ kind: "read", code });
    if (r.kind === "read") return remember(code, { info: r.info, mistakes: r.mistakes });
    if (r.kind === "no" && (r.why === "slow" || r.why === "memory")) return remember(code, { info: null, mistakes: [], stopped: r.why });
    return found();
  });
  restSoon();
  return answer;
}

// ── The scans it has ────────────────────────────────────────────────────────

interface Kept {
  parts: Set<CutPart>;
  /** How much of it had arrived: 1 for a file, the number of chunks for one still coming in. */
  size: number;
  complete: boolean;
  tilts: number[];
  /** The volume has this tilt. */
  there: boolean;
  /** Of `parts`, something that hasn't come yet, or never does. */
  lacks: ReadonlySet<CutPart>;
  /** The wind may still change when the weather service's own comes (guide.ts), or there's none, */
  windCheck?: "running" | "none";
  /** as it did so many times. */
  winds: number;
}
interface Scan {
  kept: Kept | null;
  /** The last thing being done about it: one after the other. */
  doing: Promise<Kept | null>;
  /** The decode its parts are from, or will be. */
  from?: object;
}
const scans = new Map<string, Scan>();
/** How many views show each. */
const held = new Map<string, number>();
const views = new Set<LayerView>();

const keyOf = (v: LayerVolume, angle: number) => `${v.id}|${angle}`;
const sizeOf = (v: LayerVolume) => ("urls" in v.files ? v.files.urls.length : 1);

/** Gives the worker the parts of a scan. */
async function keep(scan: string, cut: CutParts): Promise<boolean> {
  const sweeps = [cut.REF, cut.VEL, cut.RHO, cut.ZDR].filter((x) => !!x);
  const buffers = [...sweeps.flatMap((x) => [x.data.buffer, x.azStart.buffer, x.azWidth.buffer, x.table.buffer, ...(x.nyquist ? [x.nyquist.buffer] : [])]), ...(cut.ROT ? [cut.ROT.buffer] : [])];
  return (await ask({ kind: "keep", scan, cut }, buffers as Transferable[])).kind === "done";
}

/** Sees to it that the worker has these parts of a scan, as much of it as there is. Null when it couldn't be loaded. `patient`: it isn't on screen. */
function bring(v: LayerVolume, angle: number, parts: readonly CutPart[], site?: { lat: number; lon: number }, patient = false): Promise<Kept | null> {
  const key = keyOf(v, angle);
  let scan = scans.get(key);
  if (!scan) scans.set(key, (scan = { kept: null, doing: Promise.resolve(null) }));
  const s = scan;
  return (s.doing = s.doing.then(async () => {
    const have = s.kept;
    const grown = !!have && !have.complete && sizeOf(v) > have.size;
    const enough = !!have && (!have.there || parts.every((p) => have.parts.has(p)));
    if (enough && !grown) return have;
    const wanted = [...new Set([...(have?.parts ?? []), ...parts])];
    const from = (s.from = {});
    const mine = () => scans.get(key) === s && s.from === from;
    // The wind once more, from the weather service, or word that it stays as it is.
    const again = async (later: PartsResponse) => {
      if (!mine() || !s.kept) return s.kept;
      if (later.ok && later.cut && !(await keep(key, later.cut))) return s.kept;
      return (s.kept = { ...s.kept, windCheck: checkOf(later).windCheck, winds: s.kept.winds + Number(later.ok) });
    };
    const show = () => void s.doing.then(() => views.forEach((view) => view.changed(key)));
    const tell = (later: PartsResponse) => {
      if (!mine()) return;
      s.doing = s.doing.then(() => again(later)).catch(() => s.kept);
      show();
    };
    const r = await decodeParts(v.files, angle, wanted, site, { wanted: mine, tell }, patient);
    // Gone with its worker, or let go, in the meantime.
    if (!r.ok || scans.get(key) !== s) return enough ? have : null;
    // The one before won't be told anymore: this may have the other wind already.
    const awaited = have?.windCheck === "running";
    if (awaited) show();
    const { cut } = r;
    if (cut && !(await keep(key, cut))) return null;
    // Rotation is worked out from the wind.
    const lacks = new Set(wanted.filter((p) => !cut?.[p === "ROT" ? "VEL" : p]));
    return (s.kept = { parts: new Set(wanted), size: sizeOf(v), complete: r.complete, tilts: r.cuts, there: !!cut, lacks, ...checkOf(r), winds: (have?.winds ?? 0) + Number(awaited) });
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

/** Scans that couldn't be loaded are asked for again after so many seconds: soon at first, then for as long as they're looked at. */
const AGAIN_S = [15, 30, 60, 120, 300];

export class LayerView {
  private state = EMPTY;
  private readonly listeners = new Set<() => void>();
  private input: LayerInput | null = null;
  /** Counts what it was told to show: older work stops when there's something newer. */
  private turn = 0;
  private holds: string[] = [];
  /** The newest picture of each scan, and what it was painted from. */
  private pictures = new Map<string, { frame: LayerFrame; from: string }>();
  /** Scans that couldn't be loaded the last time. */
  private failing = new Set<string>();
  private again: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  /** Paints what shows a scan again. */
  private repaint: ((scan: string) => void) | null = null;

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
    if (!views.has(this)) globalThis.addEventListener?.("online", this.retry);
    views.add(this);
    this.tries = 0;
    void this.work();
  }

  /** The wind of a scan is another one now, or certain. */
  changed(scan: string) {
    this.repaint?.(scan);
  }

  close() {
    this.turn++;
    this.repaint = null;
    clearTimeout(this.again);
    this.input = null;
    this.pictures.clear();
    this.failing.clear();
    this.hold([]);
    globalThis.removeEventListener?.("online", this.retry);
    views.delete(this);
    this.tell(EMPTY);
    tidySoon();
    restSoon();
  }

  /** Asks for what's missing again. */
  private retry = () => {
    if (this.again) void this.work();
  };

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
    this.again = undefined;
    this.repaint = null;
    const input = this.input!;
    if (!layersSupported()) return this.tell({ problem: "unsupported", waiting: 0 });

    const read = await readLayer(input.code);
    if (stale()) return;
    if (!read || read.stopped) return this.tell({ problem: read?.stopped ?? "failed", mistakes: [], waiting: 0 });
    const { info, mistakes } = read;
    if (!info) return this.tell({ mistakes, problem: null, waiting: 0 });

    const { volumes, angle } = input;
    const from = Math.max(0, volumes.length - input.count);
    const shown = volumes.slice(from).map((v, i) => ({ v, before: info.before ? (volumes[from + i - 1] ?? null) : null }));
    const ids = new Set(shown.map(({ v }) => keyOf(v, angle)));
    this.hold([...new Set([...shown.flatMap(({ before }) => (before ? [keyOf(before, angle)] : [])), ...ids])]);
    tidy();
    for (const k of this.pictures.keys()) if (!ids.has(k)) this.pictures.delete(k);
    for (const k of this.failing) if (!ids.has(k)) this.failing.delete(k);

    let left = shown.length;
    let problem: LayerProblem | null = null;
    let missing = 0;
    /** Scans whose wind, say, the radar hasn't got to yet. */
    let coming = 0;
    /** Something couldn't be loaded, so it has to be asked for again; or it went with a worker that was replaced. */
    let again: "later" | "now" | null = null;
    const tilts = new Set<number>();
    const place = info.place ? (input.place ?? null) : null;
    const motion = info.motion || info.before ? (input.motion ?? null) : null;
    const wind = info.parts.includes("VEL") || info.parts.includes("ROT");
    const report = () => {
      const pictures = shown.flatMap(({ v }) => this.pictures.get(keyOf(v, angle)) ?? []);
      this.tell({
        info,
        frames: pictures.map((p) => p.frame),
        mistakes,
        waiting: left || (pictures.length ? 0 : coming),
        failed: this.failing.size,
        problem: problem ?? (left || pictures.length || coming ? null : this.failing.size ? "no-scans" : missing ? "no-tilt" : null),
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
      const seen = v.id === (input.first ?? volumes.at(-1)!.id);
      const [scan, then] = await Promise.all([bring(v, angle, info.parts, input.site, !seen), before && bring(before, angle, info.parts, input.site, !seen)]);
      if (stale() || problem) return;
      for (const t of scan?.tilts ?? []) tilts.add(Math.round(t * 10) / 10);
      if (scan) this.failing.delete(key);
      else this.failing.add(key);
      // Nothing of it, or not all there is by now.
      if (!scan || (!scan.complete && scan.size < sizeOf(v))) again ??= "later";
      const waits = !!scan?.there && !scan.complete && info.parts.some((p) => scan.lacks.has(p));
      const have = this.pictures.get(key);
      if (!scan?.there || waits) {
        if (waits) coming++;
        else if (scan) missing++;
        // Its new picture may never come, and the old one is from another layer: rather none.
        if (have?.frame.old) this.pictures.delete(key);
        return;
      }
      const lost = !!before && !then;
      if (lost) again ??= "later";
      const made = `${input.code}\n${JSON.stringify([scan.size, wind && scan.winds, before && then?.there ? [keyOf(before, angle), then.size, wind && then.winds] : null, lost, place, motion])}`;
      const windCheck = wind ? scan.windCheck : undefined;
      if (have?.from === made) {
        if (have.frame.windCheck !== windCheck) have.frame = { ...have.frame, windCheck };
        return;
      }
      const rank = v.id === this.input?.first ? 0 : shown.length - i;
      const r = await inTurn(rank, async () => {
        if (stale() || problem) return null;
        const answer = await ask({ kind: "paint", code: input.code, scan: key, before: before && then?.there ? keyOf(before, angle) : null, place, motion });
        // Said before the next one's turn: a layer that's too slow for one scan needn't try the others.
        if (answer.kind === "no" && answer.why !== "gone") problem = answer.why === "slow" || answer.why === "memory" ? answer.why : "failed";
        return answer;
      });
      if (!r || stale()) return;
      if (r.kind === "paint") {
        const { picture } = r;
        const notes = picture.notes.map((n) => (n === "no-before" && lost ? "lost-before" : n));
        if (!scan.complete && picture.untold) notes.push("coming");
        this.pictures.set(key, { frame: { id: v.id, time: v.time, picture: { ...picture, notes }, info, complete: scan.complete, old: false, windCheck }, from: made });
      } else if (r.kind === "no" && r.why === "gone") again = "now";
    };
    this.repaint = (scan) => {
      for (const [i, x] of shown.entries()) if (keyOf(x.v, angle) === scan || (x.before && keyOf(x.before, angle) === scan)) void paint(x, i).then(() => stale() || report());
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
    if (again && !problem) {
      const s = again === "now" && !this.tries ? 1 : AGAIN_S[Math.min(this.tries, AGAIN_S.length - 1)]!;
      this.tries++;
      this.again = setTimeout(() => void this.work(), s * 1000);
    }
  }
}
