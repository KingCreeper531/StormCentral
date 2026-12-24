/** Reads one place out of a loaded run: a square of each field, so some twenty short reads. */
import { type FileHandle, open, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { inflateRaw, inflateRawSync } from "node:zlib";
import { COLS, keptSquares, NX, NY, POINTS, SIDE, toPoint } from "./grid";
import { NONE, type RunInfo } from "./load";

const inflate = promisify(inflateRaw);

const SMALL = 8_192;

/** One field at a place, by hour of the run. */
export type Steps = Map<number, number>;

/** The four points around a place with how much each counts, by square. Null outside of what is kept. */
export function around(lat: number, lon: number): { square: number; point: number; share: number }[] | null {
  const [x, y] = toPoint(lat, lon);
  const i = Math.floor(x);
  const j = Math.floor(y);
  if (!(i >= 0 && j >= 0 && i < NX - 1 && j < NY - 1)) return null;
  const all = [0, 1, 2, 3].map((n) => {
    const [c, r] = [i + (n & 1), j + (n >> 1)];
    const id = Math.floor(r / SIDE) * COLS + Math.floor(c / SIDE);
    return { square: placeOf(id), point: (r % SIDE) * SIDE + (c % SIDE), share: (n & 1 ? x - i : 1 - x + i) * (n >> 1 ? y - j : 1 - y + j) };
  });
  return all.every((p) => p.square >= 0) ? all : null;
}

/** A square's place among the kept ones, or -1. */
function placeOf(id: number): number {
  const all = keptSquares();
  let from = 0;
  let to = all.length - 1;
  while (from <= to) {
    const mid = (from + to) >> 1;
    if (all[mid] === id) return mid;
    if (all[mid]! < id) from = mid + 1;
    else to = mid - 1;
  }
  return -1;
}

/** Undoes `packSquare`. */
export function unpackSquare(raw: Uint8Array, steps: number): Int16Array {
  const n = POINTS * steps;
  if (raw.length !== n * 2) throw new Error("A square of another size");
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const z = raw[i]! | (raw[n + i]! << 8);
    const d = (z >>> 1) ^ -(z & 1);
    out[i] = i % steps === 0 ? d : d + out[i - 1]!;
  }
  return out;
}

export class Run {
  private constructor(
    readonly info: RunInfo,
    private readonly files: Map<string, { file: FileHandle; starts: Uint32Array }>,
  ) {}

  /** `drives`: with the fields only a drive needs, where the run has them. */
  static async open(folder: string, drives = false): Promise<Run> {
    const all = JSON.parse(await readFile(path.join(folder, "run.json"), "utf8")) as RunInfo;
    const info = drives ? all : { ...all, fields: all.fields.filter((f) => !f.drive) };
    const squares = keptSquares().length;
    const files = new Map<string, { file: FileHandle; starts: Uint32Array }>();
    for (const { id } of info.fields) {
      const file = await open(path.join(folder, id), "r");
      const starts = new Uint32Array(squares + 1);
      await file.read(new Uint8Array(starts.buffer), 0, starts.byteLength, 0);
      if (starts[0] !== starts.byteLength || starts[squares] !== (await file.stat()).size) throw new Error(`${id}: made for other squares, or cut short`);
      files.set(id, { file, starts });
    }
    return new Run(info, files);
  }

  /** Every field at a place, between its four points, or null outside of what is kept. Directions come from the nearest one. */
  async at(lat: number, lon: number): Promise<Map<string, Steps> | null> {
    const points = around(lat, lon);
    if (!points) return null;
    const nearest = points.reduce((a, b) => (b.share > a.share ? b : a));
    const out = new Map<string, Steps>();
    await Promise.all(
      this.info.fields.map(async ({ id, unit, hours }) => {
        const steps = hours.length;
        const squares = new Map<number, Int16Array>();
        const wanted = id === "dir" ? [{ ...nearest, share: 1 }] : points;
        await Promise.all([...new Set(wanted.map((p) => p.square))].map(async (k) => squares.set(k, await this.square(id, k, steps))));
        const values: Steps = new Map();
        hours.forEach((hour, s) => {
          let sum = 0;
          let known = 0;
          for (const { square, point, share } of wanted) {
            const v = squares.get(square)![point * steps + s]!;
            if (v === NONE) continue;
            sum += v * share;
            known += share;
          }
          if (known > 0) values.set(hour, (sum / known) * unit);
        });
        out.set(id, values);
      }),
    );
    return out;
  }

  /** One square of a field: `POINTS` points, `steps` values each. */
  async square(id: string, k: number, steps: number): Promise<Int16Array> {
    const { file, starts } = this.files.get(id)!;
    const size = starts[k + 1]! - starts[k]!;
    const b = new Uint8Array(size);
    const { bytesRead } = await file.read(b, 0, size, starts[k]!);
    if (bytesRead !== size) throw new Error(`${id}: cut short`);
    // A small one is done sooner than another thread could be asked.
    return unpackSquare(size < SMALL ? inflateRawSync(b) : await inflate(b), steps);
  }

  async close() {
    await Promise.all([...this.files.values()].map((f) => f.file.close()));
  }
}
