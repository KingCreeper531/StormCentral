/**
 * The height of the ground at each kept point of the Blend's grid, from NOAA's URMA analysis, which uses the same grid,
 * and that of the HRRR's ground there. Asked for once and kept.
 */
import { readFile, rename, writeFile } from "node:fs/promises";
import { COLS, keptSquares, NX, NY, onHrrr, POINTS, SIDE } from "./grid";
import { MISSING, readGrib2 } from "./grib2";
import { readIndex } from "./index-file";
import { fileOf, get } from "./load";
import { around } from "./store";

const BUCKET = "https://noaa-urma-pds.s3.amazonaws.com";

async function heightsIn(url: string, line: string) {
  const index = await get(`${url}.idx`);
  const range = index && readIndex(new TextDecoder().decode(index)).get(line);
  const b = range && (await get(url, range));
  if (!b) throw new Error(`No terrain in ${url}`);
  return readGrib2(b);
}

export async function loadTerrain(file: string, day = Math.floor(Date.now() / 86_400_000 - 2) * 86_400_000): Promise<void> {
  const p = await heightsIn(`${BUCKET}/urma2p5.${new Date(day).toISOString().slice(0, 10).replaceAll("-", "")}/urma2p5.t00z.2dvaranl_ndfd.grb2_wexp`, "HGT:surface:anl:");
  if (p.nx !== NX || p.ny !== NY) throw new Error("URMA on another grid");
  const squares = keptSquares();
  const n = squares.length * POINTS;
  const out = new Int16Array(n * 2);
  squares.forEach((id, k) => {
    for (let n = 0; n < POINTS; n++) {
      const i = (id % COLS) * SIDE + (n % SIDE);
      const j = Math.floor(id / COLS) * SIDE + Math.floor(n / SIDE);
      const v = i < NX && j < NY ? p.numbers[j * NX + i]! : MISSING;
      out[k * POINTS + n] = v === MISSING ? 0 : Math.round((p.base + v * p.step) * p.scale);
    }
  });
  const h = await heightsIn(fileOf(day, 1, true), "HGT:surface:1 hour fcst:");
  const { at, right, up } = onHrrr();
  at.forEach((k, m) => {
    if (k < 0) return void (out[n + m] = out[m]!);
    const [x, y] = [right[m]!, up[m]!];
    const v = (h.numbers[k]! * (1 - x) + h.numbers[k + 1]! * x) * (1 - y) + (h.numbers[k + h.nx]! * (1 - x) + h.numbers[k + h.nx + 1]! * x) * y;
    out[n + m] = Math.round((h.base + v * h.step) * h.scale);
  });
  await writeFile(`${file}.part`, new Uint8Array(out.buffer));
  await rename(`${file}.part`, file);
}

export class Terrain {
  private constructor(private readonly heights: Int16Array) {}
  static async open(file: string): Promise<Terrain | null> {
    const b = await readFile(file).catch(() => null);
    if (b?.length !== keptSquares().length * POINTS * 4) return null;
    return new Terrain(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  /** Metres above the sea, between the four points around a place. */
  at(lat: number, lon: number): { blend: number; hrrr: number } {
    const half = this.heights.length / 2;
    const of = (from: number) => Math.round((around(lat, lon) ?? []).reduce((sum, { square, point, share }) => sum + share * this.heights[from + square * POINTS + point]!, 0));
    return { blend: of(0), hrrr: of(half) };
  }
}
