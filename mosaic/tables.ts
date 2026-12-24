import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { DIRECTIONS } from "./area";
import { CELLS, KMS } from "./likely";

/**
 * What never changes around a radar, one file each (`JKL.bin`, about 1.3 MB): which beams mountains hide, how high the
 * ground is, and which places echo in any weather (wind farms, ridges, towers). make-tables.ts makes them from the
 * ground's height and from random scans of two years. They are too large for the repository (tables.json says which
 * ones belong to this version); without them the rules of clean.ts do the cleaning.
 */
export interface Table {
  /** One bit for each of BEAMS that the ground hides by half or more. This and the next five: 720 directions x KMS. */
  hidden: Uint8Array;
  /** How much of the lowest beam the ground hides, percent. */
  cut: Uint8Array;
  /** In how many of the random scans there was echo of 10 dBZ and more, percent. */
  often: Uint8Array;
  /** The same for 30 dBZ and more. */
  strong: Uint8Array;
  /** How strong it was then on average, in the levels of NOAA's files. */
  usual: Uint8Array;
  /** `often` for the 1.3 degree beam. */
  oftenAbove: Uint8Array;
  /** The ground's height above the sea, metres. 360 directions x KMS. */
  ground: Int16Array;
}

/** The six lowest beams: their names in the bucket and their usual angles. The first is the lowest scan. */
export const BEAMS = ["N0B", "NAB", "N1B", "NBB", "N2B", "N3B"] as const;
export const ANGLES = [0.5, 0.9, 1.3, 1.8, 2.4, 3.1] as const;

const PLANE = DIRECTIONS * KMS;
const PLANES = ["hidden", "cut", "often", "strong", "usual", "oftenAbove"] as const;
const BYTES = PLANES.length * PLANE + CELLS * 2;

export function writeTable(t: Table): Uint8Array {
  const out = new Uint8Array(BYTES);
  PLANES.forEach((p, i) => out.set(t[p], i * PLANE));
  const dv = new DataView(out.buffer);
  t.ground.forEach((m, i) => dv.setInt16(PLANES.length * PLANE + i * 2, m, true));
  return out;
}

export function readTable(b: Uint8Array): Table {
  if (b.length !== BYTES) throw new Error("Not a table of what's around a radar");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const plane = (i: number) => b.subarray(i * PLANE, (i + 1) * PLANE);
  return {
    hidden: plane(0),
    cut: plane(1),
    often: plane(2),
    strong: plane(3),
    usual: plane(4),
    oftenAbove: plane(5),
    ground: Int16Array.from({ length: CELLS }, (_, i) => dv.getInt16(PLANES.length * PLANE + i * 2, true)),
  };
}

/** A radar's table, or null when it isn't there (or broken). They are read each time: all of them would be 180 MB. */
export async function tableOf(folder: string | null, site: string): Promise<Table | null> {
  if (!folder) return null;
  try {
    return readTable(await readFile(path.join(folder, `${site}.bin`)));
  } catch {
    return null;
  }
}

/** Which tables this version of the map goes by. They lie beside the releases of the app, in one packed file. */
export interface Tables {
  version: number;
  url: string;
  /** Of the packed file. */
  sha256: string;
  radars: number;
}

/** In the packed file each table comes after its radar's name, filled up to 8 letters. */
const NAME = 8;

/** Packs a folder of tables into one file. What comes back belongs into tables.json. */
export async function packTables(folder: string, file: string): Promise<Pick<Tables, "sha256" | "radars">> {
  const names = (await readdir(folder)).filter((n) => /^[A-Z]{3}\.bin$/.test(n)).sort();
  async function* parts() {
    for (const n of names) {
      yield Buffer.from(n.slice(0, 3).padEnd(NAME, "\0"), "latin1");
      const b = await readFile(path.join(folder, n));
      readTable(b);
      yield b;
    }
  }
  await pipeline(parts, createGzip({ level: 9 }), createWriteStream(file));
  return { sha256: await sum(file), radars: names.length };
}

async function sum(file: string) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/**
 * Sees to it that the tables of this version are in the folder, and says where. The first start fetches them; what
 * isn't the file it should be is never unpacked. null: they can't be had now.
 */
export async function getTables(folder: string, { version, url, sha256, radars }: Tables, load: typeof fetch = fetch): Promise<string | null> {
  const ready = path.join(folder, String(version));
  const there = await readFile(path.join(ready, "whole"), "utf8").catch(() => null);
  if (there === sha256) return ready;
  const packed = path.join(folder, "packed.new");
  const making = path.join(folder, "making");
  await rm(making, { recursive: true, force: true });
  await mkdir(making, { recursive: true });
  try {
    const res = await load(url, { signal: AbortSignal.timeout(10 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`The tables answered ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(packed));
    if ((await sum(packed)) !== sha256) throw new Error("The file of tables isn't the right one");
    let have = 0;
    let part: Buffer[] = [];
    let n = 0;
    await pipeline(createReadStream(packed), createGunzip(), async (chunks: AsyncIterable<Buffer>) => {
      for await (let chunk of chunks) {
        while (chunk.length) {
          const take = chunk.subarray(0, NAME + BYTES - have);
          part.push(take);
          have += take.length;
          chunk = chunk.subarray(take.length);
          if (have < NAME + BYTES) continue;
          const whole = Buffer.concat(part);
          const name = whole.toString("latin1", 0, 3);
          if (!/^[A-Z]{3}$/.test(name)) throw new Error("The file of tables is broken");
          await writeFile(path.join(making, `${name}.bin`), whole.subarray(NAME));
          part = [];
          have = 0;
          n++;
        }
      }
    });
    if (have || n !== radars) throw new Error("The file of tables is broken");
    await writeFile(path.join(making, "whole"), sha256);
    // The ones of the version before go.
    for (const old of await readdir(folder)) if (/^\d+$/.test(old)) await rm(path.join(folder, old), { recursive: true, force: true });
    await rename(making, ready);
    return ready;
  } finally {
    await rm(packed, { force: true });
    await rm(making, { recursive: true, force: true });
  }
}
