/**
 * From NOAA's GFS on its quarter-degree grid: what the National Blend doesn't have (the pressure, three layers of clouds
 * and the ozone, for the UV index), and its temperatures as a second opinion. One small file, the 48 states only.
 */
import { open, readFile, rename, writeFile } from "node:fs/promises";
import { MISSING, readGrib2 } from "./grib2";
import { readIndex } from "./index-file";
import { get } from "./load";
import type { Steps } from "./store";

const BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
/** The part that is kept: from 52° N, 128° W down to 23° N, 65° W, four points to a degree. */
const NORTH = 52;
const WEST = -128;
const NX = 63 * 4 + 1;
const NY = 29 * 4 + 1;
const WORLD = 1440;

/** Every third hour, to beyond the Blend's last. */
const EVERY_THIRD = Array.from({ length: 92 }, (_, i) => i * 3 + 3);
/** For what changes little or matters less further out: every sixth after two days. */
const FEWER = EVERY_THIRD.filter((h) => h <= 48 || h % 6 === 0);
const FIELDS: readonly { id: string; line: string; times: number; plus: number; unit: number; hours: readonly number[] }[] = [
  { id: "msl", line: "PRMSL:mean sea level:", times: 0.01, plus: 0, unit: 0.1, hours: FEWER },
  { id: "low", line: "LCDC:low cloud layer:", times: 1, plus: 0, unit: 1, hours: FEWER },
  { id: "mid", line: "MCDC:middle cloud layer:", times: 1, plus: 0, unit: 1, hours: FEWER },
  { id: "top", line: "HCDC:high cloud layer:", times: 1, plus: 0, unit: 1, hours: FEWER },
  { id: "ozone", line: "TOZNE:entire atmosphere (considered as a single layer):", times: 1, plus: 0, unit: 1, hours: FEWER },
  { id: "temp", line: "TMP:2 m above ground:", times: 1, plus: -273.15, unit: 0.1, hours: EVERY_THIRD },
  { id: "ground", line: "HGT:surface:", times: 1, plus: 0, unit: 1, hours: [3] },
];
/** Where each field's hours begin among a point's numbers, and how many there are in all. */
const STARTS = FIELDS.map((_, f) => FIELDS.slice(0, f).reduce((n, x) => n + x.hours.length, 0));
const EACH = FIELDS.reduce((n, x) => n + x.hours.length, 0);

const two = (n: number) => String(n).padStart(2, "0");
const fileOf = (began: number, hour: number) => {
  const d = new Date(began);
  const h = two(d.getUTCHours());
  return `${BUCKET}/gfs.${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}/${h}/atmos/gfs.t${h}z.pgrb2.0p25.f${String(hour).padStart(3, "0")}`;
};

/** Loads a run into `file`, or throws when it isn't all out yet. */
export async function loadSky(began: number, file: string): Promise<void> {
  const values = new Int16Array(NX * NY * EACH);
  const scratch = new Int32Array(WORLD * 721);
  // Its last hour comes last: without it, nothing is loaded in vain.
  if (!(await get(`${fileOf(began, EVERY_THIRD.at(-1)!)}.idx`))) throw new Error(`The GFS of ${new Date(began).toISOString()} isn't all out yet`);
  for (const hour of EVERY_THIRD) {
    const url = fileOf(began, hour);
    const text = await get(`${url}.idx`);
    if (!text) throw new Error(`The GFS of ${new Date(began).toISOString()} has no hour ${hour} yet`);
    const index = readIndex(new TextDecoder().decode(text));
    const wanted = FIELDS.flatMap((field, f) => (field.hours.includes(hour) ? [{ ...field, at: STARTS[f]! + field.hours.indexOf(hour) }] : []));
    const parts = await Promise.all(
      wanted.map(async ({ line }) => {
        const range = index.get(`${line}${hour} hour fcst:`) ?? index.get(`${line}${hour / 24} day fcst:`);
        const b = range && (await get(url, range));
        if (!b) throw new Error(`The GFS has no ${line} at hour ${hour}`);
        return b;
      }),
    );
    wanted.forEach(({ times, plus, unit, at }, f) => {
      const p = readGrib2(parts[f]!, scratch);
      if (p.nx !== WORLD) throw new Error("The GFS on another grid");
      const by = (p.scale * times) / unit;
      for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
          const v = p.numbers[((90 - NORTH) * 4 + j) * WORLD + (360 + WEST) * 4 + i]!;
          values[(j * NX + i) * EACH + at] = v === MISSING ? 0 : Math.round((p.base + v * p.step) * by + plus / unit);
        }
      }
    });
  }
  const head = new Float64Array([began]);
  await writeFile(`${file}.part`, Buffer.concat([Buffer.from(head.buffer), Buffer.from(values.buffer)]));
  await rename(`${file}.part`, file);
}

export class Sky {
  private constructor(
    readonly began: number,
    private readonly file: string,
  ) {}
  static async open(file: string): Promise<Sky | null> {
    const f = await open(file, "r").catch(() => null);
    if (!f) return null;
    const head = new Float64Array(1);
    await f.read(new Uint8Array(head.buffer), 0, 8, 0);
    const whole = (await f.stat()).size === 8 + NX * NY * EACH * 2;
    await f.close();
    return whole ? new Sky(head[0]!, file) : null;
  }

  private all: Int16Array | null = null;
  /** Between the four points around the place. The whole file (some 20 MB) stays in memory. */
  async at(lat: number, lon: number): Promise<Map<string, Steps>> {
    if (!this.all) {
      const b = await readFile(this.file);
      this.all = new Int16Array(b.buffer.slice(b.byteOffset + 8, b.byteOffset + b.length));
    }
    const x = Math.min(NX - 1.001, Math.max(0, (lon - WEST) * 4));
    const y = Math.min(NY - 1.001, Math.max(0, (NORTH - lat) * 4));
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const out = new Map<string, Steps>();
    FIELDS.forEach(({ id, unit, hours }, f) => {
      const steps: Steps = new Map();
      hours.forEach((hour, s) => {
        let v = 0;
        for (const n of [0, 1, 2, 3]) {
          const share = (n & 1 ? x - i : 1 - x + i) * (n >> 1 ? y - j : 1 - y + j);
          v += share * this.all![((j + (n >> 1)) * NX + i + (n & 1)) * EACH + STARTS[f]! + s]!;
        }
        steps.set(hour, v * unit);
      });
      out.set(id, steps);
    });
    return out;
  }
}
