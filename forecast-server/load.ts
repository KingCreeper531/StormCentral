/**
 * Loads one run of the National Blend: only the fields the forecast needs, by byte range, one field after the other so
 * that never more than one of its hours is in memory for each worker. What is unpacked goes to a scratch file, hour by
 * hour; from there each square of the grid is packed on its own, with all its hours.
 *
 * A run is written to a folder of its own that gets its name only when everything is in it, so nothing half loaded is
 * ever served.
 */
import { existsSync, readSync, writeSync } from "node:fs";
import { type FileHandle, mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { deflateRawSync } from "node:zlib";
import { DRIVE_FIELDS, FIELDS, HRRR_FIELDS, LAST, lineFor, type Field } from "./fields";
import { COLS, HRRR_NX, HRRR_NY, keptSquares, NX, NY, onHrrr, POINTS, SIDE } from "./grid";
import { MISSING, readGrib2 } from "./grib2";
import { readIndex, type Range } from "./index-file";

const BUCKET = "https://noaa-nbm-grib2-pds.s3.amazonaws.com";
const HRRR_BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";
const HRRR_LAST = 48;
/** What a point without a value is kept as. */
export const NONE = -32768;
/** Also what the weather along a drive needs (fields.ts). */
const DRIVES = process.env.FORECAST_DRIVE === "1";
/** All of them together: a finished forecast doesn't wait longer for what only drives need. */
const DRIVES_MS = 120_000;
/** One is enough: a run then takes some minutes of one core. */
const WORKERS = Math.max(1, Number(process.env.FORECAST_WORKERS) || 1);
/** Requests at a time for each worker: enough to keep it busy while others are on their way. */
const AHEAD = 3;
/** Squares packed at a time by each worker. */
const SLICE = 400;

export interface FieldInfo {
  id: string;
  unit: number;
  /** The hours of the run it has. */
  hours: number[];
  /** Only for a drive (fields.ts). */
  drive?: true;
}
export interface RunInfo {
  /** When the run began and when it was loaded (epoch ms). */
  began: number;
  loaded: number;
  /** What it took to download. */
  megabytes?: number;
  fields: FieldInfo[];
  /** Of the fields for drives, those that are missing or lack hours, and how many hours they have. */
  gaps?: Record<string, number>;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A part of a file, or all of it. Asks again after a failure, waiting longer each time; `null` when it isn't there. */
export async function get(url: string, range?: Range): Promise<Uint8Array | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: range ? { Range: `bytes=${range[0]}-${range[1]}` } : {}, signal: AbortSignal.timeout(60_000) });
      if (res.status === 404 || res.status === 403) return null;
      if (res.status !== (range ? 206 : 200)) throw new Error(`${res.status} for ${url}`);
      const body = new Uint8Array(await res.arrayBuffer());
      if (range && body.length !== range[1] - range[0] + 1) throw new Error(`Cut short: ${url}`);
      return body;
    } catch (err) {
      if (attempt === 5) throw err;
      await pause(1000 * 2 ** attempt);
    }
  }
}

const two = (n: number) => String(n).padStart(2, "0");
/** The address of a run's file for one hour. */
export function fileOf(began: number, hour: number, hrrr = false): string {
  const d = new Date(began);
  const day = `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`;
  const h = two(d.getUTCHours());
  if (hrrr) return `${HRRR_BUCKET}/hrrr.${day}/conus/hrrr.t${h}z.wrfsfcf${two(hour)}.grib2`;
  return `${BUCKET}/blend.${day}/${h}/core/blend.t${h}z.core.f${String(hour).padStart(3, "0")}.co.grib2`;
}

/** Whether a run's file for an hour is at a full 3rd or 6th hour of the day (UTC): only those have every field. */
const onThe = (began: number, hour: number, every: number) => (began / 3_600_000 + hour) % every === 0;

/** The hours this loads: each up to 36, every third up to the last full 6th hour of the day (UTC) within 192, every sixth after. */
export const hoursOf = (began: number) => {
  const thirds = 192 - (((began / 3_600_000) % 6) + 192) % 6;
  return Array.from({ length: LAST }, (_, i) => i + 1).filter((h) => h <= 36 || onThe(began, h, h <= thirds ? 3 : 6));
};

/** Several at a time, in order. */
export async function inTurns<T>(items: readonly T[], atOnce: number, run: (item: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (next < items.length) {
      const i = next++;
      await run(items[i]!, i);
    }
  }));
}

interface Job {
  url: string;
  range: Range;
  step: number;
}
/** The first hours of a run are also kept on their own: once it's old, they are what is known about the hours gone by. */
export const FIRST_HOURS = 12;
export const FIRST = "first";

/** A field's file: first where each square begins, then the squares. */
class SquareFile {
  private readonly starts: Uint32Array<ArrayBuffer>;
  private k = 0;
  private constructor(
    private readonly file: FileHandle,
    squares: number,
  ) {
    this.starts = new Uint32Array(squares + 1);
    this.starts[0] = this.starts.byteLength;
  }
  static make = async (name: string, squares: number) => new SquareFile(await open(name, "w"), squares);
  async add({ sizes, whole }: Squares) {
    await this.file.write(whole, 0, whole.length, this.starts[this.k]!);
    for (const size of sizes) this.starts[this.k + 1] = this.starts[this.k++]! + size;
  }
  /** Writes it out for good and says how large it is. */
  async done(): Promise<number> {
    await this.file.write(new Uint8Array(this.starts.buffer), 0, this.starts.byteLength, 0);
    await this.file.sync();
    await this.file.close();
    return this.starts[this.k]!;
  }
}

interface Squares {
  sizes: number[];
  whole: Uint8Array<ArrayBuffer>;
}

type Ask = { do: "read"; field: Field; steps: number; jobs: Job[] } | { do: "pack"; steps: number; first: number; from: number; to: number };

const scratch = new Int32Array(isMainThread ? 0 : NX * NY);

const hrrrScratch = new Int32Array(isMainThread ? 0 : HRRR_NX * HRRR_NY);
let hrrrPoints: ReturnType<typeof onHrrr> | null = null;

/** What may be kept of a field, in the units it's kept in; a step more, because NOAA rounds too. */
const limits = ({ between: [from, to], unit }: Field) => [from / unit - 1, to / unit + 1] as const;
const damaged = (field: Field, v: number) => new Error(`${field.id} of ${(v * field.unit).toFixed(1)}: the file is damaged`);

/** The same for a field of the HRRR, between its four points around each of the Blend's. */
function placeHrrr(b: Uint8Array, field: Field, out: Int16Array) {
  const { nx, ny, numbers, base, step: size, scale } = readGrib2(b, hrrrScratch);
  if (nx !== HRRR_NX || ny !== HRRR_NY) throw new Error(`Another grid: ${nx} by ${ny}`);
  const by = (scale * (field.times ?? 1)) / field.unit;
  const plus = base * by + (field.plus ?? 0) / field.unit;
  const [least, most] = limits(field);
  const { at, right, up } = (hrrrPoints ??= onHrrr());
  for (let p = 0; p < at.length; p++) {
    const k = at[p]!;
    if (k < 0) {
      out[p] = NONE;
      continue;
    }
    const [x, y] = field.nearest ? [Math.round(right[p]!), Math.round(up[p]!)] : [right[p]!, up[p]!];
    const v = (numbers[k]! * (1 - x) + numbers[k + 1]! * x) * (1 - y) + (numbers[k + nx]! * (1 - x) + numbers[k + nx + 1]! * x) * y;
    const kept = plus + v * size * by;
    if (!(kept >= least && kept <= most)) throw damaged(field, kept);
    out[p] = Math.round(kept);
  }
}

/** Takes a field's numbers to their squares, in the units they're kept in. */
function place(b: Uint8Array, field: Field, out: Int16Array, squares: Int32Array) {
  const { nx, ny, numbers, base, step: size, scale } = readGrib2(b, scratch);
  if (nx !== NX || ny !== NY) throw new Error(`Another grid: ${nx} by ${ny}`);
  const by = (scale * (field.times ?? 1)) / field.unit;
  const plus = base * by + (field.plus ?? 0) / field.unit;
  const [least, most] = limits(field);
  for (let k = 0; k < squares.length; k++) {
    const row = Math.floor(squares[k]! / COLS) * SIDE;
    const col = (squares[k]! % COLS) * SIDE;
    let at = k * POINTS;
    for (let j = row; j < row + SIDE; j++) {
      for (let i = col; i < col + SIDE; i++, at++) {
        const v = j < NY && i < NX ? numbers[j * NX + i]! : MISSING;
        const kept = plus + v * size * by;
        if (v !== MISSING && !(kept >= least && kept <= most)) throw damaged(field, kept);
        out[at] = v === MISSING ? NONE : Math.round(kept);
      }
    }
  }
}

/** A square's numbers as differences over time, low bytes first and then the high ones, which are nearly all the same. */
export function packSquare(values: Int16Array, steps: number): Buffer {
  const n = values.length;
  const raw = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) {
    const d = i % steps === 0 ? values[i]! : values[i]! - values[i - 1]!;
    // Zigzag, so that small differences of either sign have an empty high byte. Wraps at 16 bits, as unpacking does.
    const z = ((d << 1) ^ ((d << 16) >> 31)) & 0xffff;
    raw[i] = z & 255;
    raw[n + i] = z >> 8;
  }
  return deflateRawSync(raw, { level: 4 });
}

async function work() {
  const squares = keptSquares();
  const one = new Int16Array(squares.length * POINTS);
  const scratchFile = await open((workerData as { scratch: string }).scratch, "r+");
  parentPort!.on("message", async (ask: Ask) => {
    try {
      if (ask.do === "read") {
        let bytes = 0;
        let ms = 0;
        await inTurns(ask.jobs, AHEAD, async ({ url, range, step }) => {
          const b = await get(url, range);
          if (!b) throw new Error(`Gone: ${url}`);
          bytes += b.length;
          const began = performance.now();
          if (ask.field.hrrr) placeHrrr(b, ask.field, one);
          else place(b, ask.field, one, squares);
          ms += performance.now() - began;
          // At once, before the next one is unpacked into the same place.
          writeSync(scratchFile.fd, one, 0, one.byteLength, step * one.byteLength);
        });
        parentPort!.postMessage({ bytes, ms });
      } else {
        const count = (ask.to - ask.from) * POINTS;
        const all = new Int16Array(count * ask.steps);
        const hour = new Int16Array(count);
        for (let s = 0; s < ask.steps; s++) {
          if (count && readSync(scratchFile.fd, hour, 0, hour.byteLength, s * one.byteLength + ask.from * POINTS * 2) !== hour.byteLength) throw new Error("The scratch file is cut short");
          for (let p = 0, at = s; p < count; p++, at += ask.steps) all[at] = hour[p]!;
        }
        const size = POINTS * ask.steps;
        const pack = (steps: number): Squares => {
          const parts: Buffer[] = [];
          const some = new Int16Array(POINTS * steps);
          for (let k = 0; k < ask.to - ask.from; k++) {
            for (let p = 0; p < POINTS; p++) some.set(all.subarray(k * size + p * ask.steps, k * size + p * ask.steps + steps), p * steps);
            parts.push(packSquare(some, steps));
          }
          const whole = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
          parts.reduce((at, p) => (whole.set(p, at), at + p.length), 0);
          return { sizes: parts.map((p) => p.length), whole };
        };
        const run = pack(ask.steps);
        const first = pack(ask.first);
        parentPort!.postMessage({ run, first }, [run.whole.buffer, first.whole.buffer]);
      }
    } catch (err) {
      parentPort!.postMessage({ error: String(err) });
    }
  });
  parentPort!.postMessage({ ready: true });
}

export const runName = (began: number, kind: Kind = "run") => new Date(began).toISOString().slice(0, 13).replace(/[-T]/g, "") + (kind === "update" ? "-update" : "");

/** Whether all of a run is there: its last file's index is among the last things to be written. */
export async function isOut(began: number): Promise<boolean> {
  return (await get(`${fileOf(began, Math.max(...hoursOf(began)))}.idx`)) != null;
}
/** The same for the HRRR up to an hour: its first 18 are there after some 85 minutes, its two days after 110. */
export const hrrrIsOut = async (began: number, last: number) => (await get(`${fileOf(began, last, true)}.idx`)) != null;

/** What is loaded of a run: all of it; an update, the first 36 hours of a run in between, laid over the last whole one; or `FIRST_HOURS`, for yesterday. */
export type Kind = "run" | "update" | "first";
export const UPDATE_HOURS = 36;
/** How far every hour's HRRR goes; only those of 0, 6, 12 and 18 UTC have two days. */
export const HRRR_SHORT = 18;
export const hrrrReach = (began: number) => (began % (6 * 3_600_000) === 0 ? HRRR_LAST : HRRR_SHORT);
export const updateIsOut = async (began: number) => (await get(`${fileOf(began, UPDATE_HOURS)}.idx`)) != null;

/**
 * Loads a run into `dir`, or a part of it. `script` is this very file, which the workers run too.
 */
export async function loadRun(began: number, dir: string, script: string, log: (s: string) => void = () => {}, kind: Kind = "run"): Promise<RunInfo> {
  const start = performance.now();
  const allHours = hoursOf(began).filter((h) => h <= (kind === "run" ? LAST : kind === "update" ? UPDATE_HOURS : FIRST_HOURS));
  const hrrrLast = kind === "run" ? hrrrReach(began) : HRRR_SHORT;
  const indexes = new Map<number, Map<string, Range>>();
  await inTurns(allHours, 6, async (hour) => {
    const text = await get(`${fileOf(began, hour)}.idx`);
    if (!text) throw new Error(`Hour ${hour} isn't there`);
    indexes.set(hour, readIndex(new TextDecoder().decode(text)));
  });
  // Without the HRRR there is still a forecast, a little less good for today and tomorrow.
  const hrrrIndexes = new Map<number, Map<string, Range>>();
  if (kind !== "first" && (await hrrrIsOut(began, hrrrLast))) {
    await inTurns(Array.from({ length: hrrrLast }, (_, i) => i + 1), 6, async (hour) => {
      const text = await get(`${fileOf(began, hour, true)}.idx`);
      const index = text && readIndex(new TextDecoder().decode(text));
      if (index && HRRR_FIELDS.every((f) => index.has(lineFor(f, hour)))) hrrrIndexes.set(hour, index);
    });
    if (hrrrIndexes.size < hrrrLast) hrrrIndexes.clear();
  }
  log(`indexes ${((performance.now() - start) / 1000).toFixed(1)} s`);

  const squares = keptSquares();
  const answer = <T>(w: Worker) =>
    new Promise<T>((resolve, reject) => {
      const clear = () => {
        w.off("message", got);
        w.off("error", bad);
      };
      const got = (m: T & { error?: string }) => {
        clear();
        if (m.error) reject(new Error(m.error));
        else resolve(m);
      };
      const bad = (err: unknown) => {
        clear();
        reject(err);
      };
      w.on("message", got);
      w.on("error", bad);
    });
  const name = runName(began, kind);
  const tmp = path.join(dir, `${name}.part`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(path.join(tmp, FIRST), { recursive: true });
  const scratch = path.join(tmp, "scratch");
  await writeFile(scratch, "");
  const workers = Array.from({ length: WORKERS }, () => new Worker(script, { workerData: { scratch }, resourceLimits: { maxYoungGenerationSizeMb: 16, maxOldGenerationSizeMb: 128 } }));
  try {
    await Promise.all(workers.map((w) => answer(w)));
    const fields: FieldInfo[] = [];
    const firsts: FieldInfo[] = [];
    let total = 0;
    const load = async (field: Field) => {
      const t0 = performance.now();
      const jobs: Omit<Job, "step">[] = [];
      const hours: number[] = [];
      for (const hour of field.hrrr ? [...hrrrIndexes.keys()].sort((a, b) => a - b) : allHours) {
        if (hour > field.until || !onThe(began, hour, field.every)) continue;
        const range = (field.hrrr ? hrrrIndexes : indexes).get(hour)?.get(lineFor(field, hour));
        if (!range) {
          if (field.drive) continue;
          // Never left out of a whole file (seen in four days of them): what isn't in the index isn't out, or the index is damaged.
          if (field.every === 1) throw new Error(`Hour ${hour} has no ${field.id}`);
          continue;
        }
        hours.push(hour);
        jobs.push({ url: fileOf(began, hour, field.hrrr), range });
      }
      if (!hours.length && (field.drive || kind !== "run")) return;
      if (!hours.length) throw new Error(`Nothing of ${field.id} in the run`);
      const steps = hours.length;
      const done = await Promise.all(
        workers.map((w, k) => {
          const said = answer<{ bytes: number; ms: number }>(w);
          w.postMessage({ do: "read", field, steps, jobs: jobs.map((j, step) => ({ ...j, step })).filter((_, i) => i % WORKERS === k) } satisfies Ask);
          return said;
        }),
      );
      const t1 = performance.now();
      const early = field.drive ? [] : hours.filter((h) => h <= FIRST_HOURS);
      const whole = await SquareFile.make(path.join(tmp, field.id), squares.length);
      const first = field.drive ? null : await SquareFile.make(path.join(tmp, FIRST, field.id), squares.length);
      for (let from = 0; from < squares.length; from += SLICE * WORKERS) {
        const packed = await Promise.all(
          workers.map((w, k) => {
            const said = answer<{ run: Squares; first: Squares }>(w);
            const at = Math.min(squares.length, from + k * SLICE);
            w.postMessage({ do: "pack", steps, first: early.length, from: at, to: Math.min(squares.length, at + SLICE) } satisfies Ask);
            return said;
          }),
        );
        for (const p of packed) {
          await whole.add(p.run);
          await first?.add(p.first);
        }
      }
      const kept = (await whole.done()) + ((await first?.done()) ?? 0);
      if (early.length) firsts.push({ id: field.id, unit: field.unit, hours: early });
      fields.push({ id: field.id, unit: field.unit, hours, ...(field.drive && { drive: true }) });
      const bytes = done.reduce((n, d) => n + d.bytes, 0);
      total += bytes;
      log(`${field.id}: ${steps} steps, ${(bytes / 1e6).toFixed(0)} MB, read ${((t1 - t0) / 1000).toFixed(1)} s (unpacking ${(done.reduce((n, d) => n + d.ms, 0) / 1000).toFixed(1)} s), kept ${(kept / 1e6).toFixed(1)} MB in ${((performance.now() - t1) / 1000).toFixed(1)} s`);
    };
    for (const field of hrrrIndexes.size ? [...FIELDS, ...HRRR_FIELDS] : FIELDS) if (!field.whole || kind !== "update") await load(field);
    // Last, because nothing may be loaded after one that failed or takes too long: parts of it may still be on their way.
    const gaps: Record<string, number> = {};
    if (DRIVES && kind !== "first") {
      let over = false;
      let why = "";
      const all = (async () => {
        for (const field of DRIVE_FIELDS) if (!over && (!field.hrrr || hrrrIndexes.size)) await load(field);
      })();
      let timer: NodeJS.Timeout | undefined;
      const limit = new Promise((_, no) => (timer = setTimeout(() => no(new Error(`not done after ${DRIVES_MS / 1000} s`)), DRIVES_MS)));
      await Promise.race([all, limit]).catch((err) => (why = `: ${String(err)}`));
      over = true;
      clearTimeout(timer);
      all.catch(() => {});
      for (const f of DRIVE_FIELDS) {
        const has = fields.find((g) => g.id === f.id)?.hours.length ?? 0;
        if (has < (f.hrrr ? hrrrLast : allHours.filter((h) => h <= f.until).length)) gaps[f.id] = has;
      }
      if (Object.keys(gaps).length) log(`${name} for drives lacks hours of ${Object.entries(gaps).map(([id, n]) => `${id} (has ${n})`).join(", ")}${why}`);
    }
    const info: RunInfo = { began, loaded: Date.now(), megabytes: Math.round(total / 1e6), fields: [...fields], ...(Object.keys(gaps).length && { gaps }) };
    await rm(scratch);
    await writeFile(path.join(tmp, FIRST, "run.json"), JSON.stringify({ ...info, fields: firsts } satisfies RunInfo));
    if (kind === "first") for (const f of await readdir(tmp)) if (f !== FIRST) await rm(path.join(tmp, f));
    if (kind === "update") await rm(path.join(tmp, FIRST), { recursive: true });
    if (kind !== "first") await writeFile(path.join(tmp, "run.json"), JSON.stringify(info));
    const final = path.join(dir, name);
    await rm(final, { recursive: true, force: true });
    await rename(tmp, final);
    log(`${name}: ${(total / 1e6).toFixed(0)} MB in ${((performance.now() - start) / 1000).toFixed(0)} s`);
    return info;
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
    if (existsSync(tmp)) await rm(tmp, { recursive: true, force: true });
  }
}

/** The runs in `dir`, or the updates, newest first. */
export async function runsIn(dir: string, kind: Kind = "run"): Promise<string[]> {
  return (await readdir(dir).catch(() => [])).filter((n) => (kind === "update" ? /^\d{10}-update$/ : /^\d{10}$/).test(n)).sort().reverse();
}

if (parentPort && (workerData as { scratch?: unknown } | null)?.scratch) void work();
