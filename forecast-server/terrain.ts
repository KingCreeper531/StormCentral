/** The height of the ground at each point of the Blend's grid, from NOAA's URMA analysis, which uses the same grid. Asked for once and kept. */
import { readFile, rename, writeFile } from "node:fs/promises";
import { COLS, keptSquares, NX, NY, POINTS, SIDE } from "./grid";
import { MISSING, readGrib2 } from "./grib2";
import { readIndex } from "./index-file";
import { get } from "./load";
import { around } from "./store";

const BUCKET = "https://noaa-urma-pds.s3.amazonaws.com";

export async function loadTerrain(file: string, day = Date.now() - 2 * 86_400_000): Promise<void> {
  const url = `${BUCKET}/urma2p5.${new Date(day).toISOString().slice(0, 10).replaceAll("-", "")}/urma2p5.t00z.2dvaranl_ndfd.grb2_wexp`;
  const index = await get(`${url}.idx`);
  const range = index && readIndex(new TextDecoder().decode(index)).get("HGT:surface:anl:");
  const b = range && (await get(url, range));
  if (!b) throw new Error("No terrain in URMA's files");
  const p = readGrib2(b);
  if (p.nx !== NX || p.ny !== NY) throw new Error("URMA on another grid");
  const squares = keptSquares();
  const out = new Int16Array(squares.length * POINTS);
  squares.forEach((id, k) => {
    for (let n = 0; n < POINTS; n++) {
      const i = (id % COLS) * SIDE + (n % SIDE);
      const j = Math.floor(id / COLS) * SIDE + Math.floor(n / SIDE);
      const v = i < NX && j < NY ? p.numbers[j * NX + i]! : MISSING;
      out[k * POINTS + n] = v === MISSING ? 0 : Math.round((p.base + v * p.step) * p.scale);
    }
  });
  await writeFile(`${file}.part`, new Uint8Array(out.buffer));
  await rename(`${file}.part`, file);
}

export class Terrain {
  private constructor(private readonly heights: Int16Array) {}
  static async open(file: string): Promise<Terrain | null> {
    const b = await readFile(file).catch(() => null);
    if (b?.length !== keptSquares().length * POINTS * 2) return null;
    return new Terrain(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  /** Metres above the sea, between the four points around a place. */
  at(lat: number, lon: number): number {
    return Math.round((around(lat, lon) ?? []).reduce((sum, { square, point, share }) => sum + share * this.heights[square * POINTS + point]!, 0));
  }
}
