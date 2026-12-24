import { createInflate, gunzipSync } from "node:zlib";

/**
 * NOAA's own two national maps, to score ours against (score.ts): the base map the app shows, and the one of the lowest
 * beams. Each is a gzipped GRIB file with a PNG picture of 16 bits a pixel in it, 7000 x 3500 cells of 0.01 degrees.
 */
export const MRMS_BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com";
export const NOAA_MAPS = { base: "MergedBaseReflectivityQC_00.50", lowest: "SeamlessHSR_00.00" } as const;
export const WIDTH = 7000;
export const HEIGHT = 3500;
/** The middle of its first cell, in the northwest. */
const NORTH = 54.995;
const WEST = -129.995;
const CELL = 0.01;

/** Values as in our own pieces: half a dBZ a step from -33, 0 for nothing. Under 5 dBZ is nothing. */
export type Grid = Uint8Array;
export const levelOf = (dbz: number) => (dbz < 5 ? 0 : Math.min(255, Math.round((dbz + 33) * 2)));

/** The cell of a place, -1 outside. */
export function cellAt(lat: number, lon: number): number {
  const y = Math.round((NORTH - lat) / CELL);
  const x = Math.round((lon - WEST) / CELL);
  return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? -1 : y * WIDTH + x;
}
export const placeOf = (cell: number) => ({ lat: NORTH - Math.floor(cell / WIDTH) * CELL, lon: WEST + (cell % WIDTH) * CELL });

/** One of its files, read line by line: unpacked it would be 50 MB. */
export async function readMap(file: Uint8Array): Promise<Grid> {
  const b = gunzipSync(file);
  if (b.toString("latin1", 0, 4) !== "GRIB") throw new Error("Not a GRIB file");
  const at: Record<number, number> = {};
  for (let p = 16; p < b.length - 5; p += b.readUInt32BE(p)) {
    at[b[p + 4]!] = p;
    if (b[p + 4] === 7 || b.readUInt32BE(p) < 5) break;
  }
  const [grid, rep, data] = [at[3], at[5], at[7]];
  if (!grid || !rep || !data || b.readUInt32BE(grid + 30) !== WIDTH || b.readUInt32BE(grid + 34) !== HEIGHT || b.readUInt16BE(rep + 9) !== 41) throw new Error("NOAA's map has another format");
  const signed = (v: number) => (v & 0x8000 ? -(v & 0x7fff) : v);
  const lowest = b.readFloatBE(rep + 11);
  const binary = 2 ** signed(b.readUInt16BE(rep + 15));
  const decimal = 10 ** -signed(b.readUInt16BE(rep + 17));
  const levels = Uint8Array.from({ length: 65_536 }, (_, v) => levelOf((lowest + v * binary) * decimal));

  const png = b.subarray(data + 5);
  if (png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(16) !== WIDTH || png[24] !== 16 || png[25] !== 0 || png[28] !== 0) throw new Error("NOAA's map has another format");
  const inflate = createInflate();
  for (let p = 8; p + 8 <= png.length; p += 12 + png.readUInt32BE(p)) {
    const kind = png.toString("latin1", p + 4, p + 8);
    if (kind === "IDAT") inflate.write(png.subarray(p + 8, p + 8 + png.readUInt32BE(p)));
    if (kind === "IEND") break;
  }
  inflate.end();

  const out = new Uint8Array(WIDTH * HEIGHT);
  const bytes = WIDTH * 2;
  let line = new Uint8Array(bytes);
  let above = new Uint8Array(bytes);
  let filter = -1;
  let n = 0;
  let y = 0;
  for await (const chunk of inflate as AsyncIterable<Buffer>) {
    for (let i = 0; i < chunk.length && y < HEIGHT; ) {
      if (filter < 0) {
        filter = chunk[i++]!;
        n = 0;
        continue;
      }
      const until = Math.min(chunk.length, i + bytes - n);
      for (; i < until; i++, n++) {
        const left = n > 1 ? line[n - 2]! : 0;
        const up = above[n]!;
        let add = 0;
        if (filter === 1) add = left;
        else if (filter === 2) add = up;
        else if (filter === 3) add = (left + up) >> 1;
        else if (filter === 4) {
          const corner = n > 1 ? above[n - 2]! : 0;
          const p = left + up - corner;
          const [a, c, d] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
          add = a <= c && a <= d ? left : c <= d ? up : corner;
        }
        line[n] = chunk[i]! + add;
      }
      if (n < bytes) break;
      for (let x = 0; x < WIDTH; x++) out[y * WIDTH + x] = levels[line[2 * x]! * 256 + line[2 * x + 1]!]!;
      [line, above] = [above, line];
      filter = -1;
      y++;
    }
  }
  if (y < HEIGHT) throw new Error("NOAA's map is cut off");
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The newest of a map's files that was there at a time. */
export async function mapAt(which: keyof typeof NOAA_MAPS, time: number, load: typeof fetch = fetch): Promise<Grid | null> {
  const name = NOAA_MAPS[which];
  const ask = async (path: string) => {
    const res = await load(`${MRMS_BUCKET}/${path}`, { signal: AbortSignal.timeout(60_000), cache: "no-store" });
    if (!res.ok) throw new Error(`NOAA's map answered ${res.status}`);
    return res;
  };
  let best = "";
  for (const t of [time - 3_600_000, time]) {
    const d = new Date(t);
    const day = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    const text = await (await ask(`?list-type=2&prefix=CONUS/${name}/${day}/MRMS_${name}_${day}-${pad(d.getUTCHours())}`)).text();
    for (const m of text.matchAll(/<Key>([^<]+)<\/Key>\s*<LastModified>([^<]+)<\/LastModified>/g)) if (Date.parse(m[2]!) <= time && m[1]! > best) best = m[1]!;
  }
  return best ? readMap(new Uint8Array(await (await ask(best)).arrayBuffer())) : null;
}
