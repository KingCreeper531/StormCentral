/**
 * What falls where (rain, snow, hail), straight from NOAA's own file into the browser: about 180 KB for the whole lower 48,
 * every 2 minutes. It's unpacked line by line and only the square around a place is kept. For a worker.
 */
import { kindOf } from "./radar-cut";

const BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com";
const NAME = "PrecipFlag_00.00";
const [WIDTH, HEIGHT, NORTH, WEST, CELL] = [7000, 3500, 55, -130, 0.01];

export interface Kinds {
  time: number;
  west: number;
  north: number;
  cell: number;
  size: number;
  kind: Uint8Array;
}

const two = (n: number) => String(n).padStart(2, "0");
const timeOf = (key: string) => {
  const m = /_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(key);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : NaN;
};

/** The newest file at a time: its address and when the radars looked. Null when there's none from this hour or the one before. */
export async function newestKinds(at: number, load: typeof fetch = fetch): Promise<{ url: string; time: number } | null> {
  for (const t of [at, at - 3_600_000]) {
    const d = new Date(t);
    const day = `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`;
    const res = await load(`${BUCKET}/?list-type=2&prefix=CONUS/${NAME}/${day}/MRMS_${NAME}_${day}-${two(d.getUTCHours())}`);
    if (!res.ok) throw new Error(`NOAA's list answered ${res.status}`);
    const keys = [...(await res.text()).matchAll(/<Key>([^<]+)/g)].map((m) => m[1]!).filter((k) => timeOf(k) <= at);
    const key = keys.sort().at(-1);
    if (key) return { url: `${BUCKET}/${key}`, time: timeOf(key) };
  }
  return null;
}

const through = (data: Uint8Array<ArrayBuffer>, how: CompressionFormat) => new Blob([data]).stream().pipeThrough(new DecompressionStream(how));

/** Reads the square of `size` cells a side around a place out of a file. */
export async function readKinds(file: ArrayBuffer, time: number, lat: number, lon: number, size = 64): Promise<Kinds> {
  const b = new Uint8Array(await new Response(through(new Uint8Array(file), "gzip")).arrayBuffer());
  const v = new DataView(b.buffer);
  const part: number[] = [];
  for (let p = 16; p < b.length - 5 && v.getUint32(p) >= 5; p += v.getUint32(p)) {
    part[b[p + 4]!] = p;
    if (b[p + 4] === 7) break;
  }
  const [grid, how, data] = [part[3], part[5], part[7]];
  const other = () => new Error("NOAA's file has another format");
  if (v.getUint32(0) !== 0x47524942 || !grid || !how || !data || v.getUint32(grid + 30) !== WIDTH || v.getUint32(grid + 34) !== HEIGHT || v.getUint16(how + 9) !== 41) throw other();
  const signed = (n: number) => (n & 0x8000 ? -(n & 0x7fff) : n);
  const [low, by, tenth] = [v.getFloat32(how + 11), 2 ** signed(v.getUint16(how + 15)), 10 ** -signed(v.getUint16(how + 17))];
  const png = data + 5;
  const deep = b[png + 24]! / 8;
  if (v.getUint32(png) !== 0x89504e47 || v.getUint32(png + 16) !== WIDTH || (deep !== 1 && deep !== 2) || b[png + 25] !== 0 || b[png + 28] !== 0) throw other();
  const packed: Uint8Array<ArrayBuffer>[] = [];
  for (let p = png + 8; p + 8 <= b.length; p += 12 + v.getUint32(p)) {
    const what = v.getUint32(p + 4);
    if (what === 0x49444154) packed.push(b.subarray(p + 8, p + 8 + v.getUint32(p)));
    if (what === 0x49454e44) break;
  }
  const x0 = Math.floor((lon - WEST) / CELL) - size / 2;
  const y0 = Math.floor((NORTH - lat) / CELL) - size / 2;
  const kind = new Uint8Array(size * size);
  const bytes = WIDTH * deep;
  let [line, above] = [new Uint8Array(bytes), new Uint8Array(bytes)];
  let [filter, n, y] = [-1, 0, 0];
  const last = Math.min(HEIGHT, y0 + size);
  const reader = new Blob(packed).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  while (y < last) {
    const { done, value } = await reader.read();
    if (done) throw new Error("NOAA's file is cut off");
    for (let i = 0; i < value.length && y < last; ) {
      if (filter < 0) {
        filter = value[i++]!;
        n = 0;
        continue;
      }
      const until = Math.min(value.length, i + bytes - n);
      if (filter === 0) {
        line.set(value.subarray(i, until), n);
        n += until - i;
        i = until;
      } else
        for (; i < until; i++, n++) {
          const left = n >= deep ? line[n - deep]! : 0;
          const up = above[n]!;
          let add = filter === 1 ? left : filter === 2 ? up : (left + up) >> 1;
          if (filter === 4) {
            const corner = n >= deep ? above[n - deep]! : 0;
            const [pl, pu, pc] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
            add = pl <= pu && pl <= pc ? left : pu <= pc ? up : corner;
          }
          line[n] = value[i]! + add;
        }
      if (n < bytes) break;
      if (y >= y0)
        for (let x = Math.max(0, x0); x < Math.min(WIDTH, x0 + size); x++) {
          const raw = deep === 2 ? line[2 * x]! * 256 + line[2 * x + 1]! : line[x]!;
          kind[(y - y0) * size + x - x0] = kindOf(Math.round((low + raw * by) * tenth));
        }
      [line, above] = [above, line];
      filter = -1;
      y++;
    }
  }
  void reader.cancel();
  return { time, west: WEST + x0 * CELL, north: NORTH - y0 * CELL, cell: CELL, size, kind };
}
