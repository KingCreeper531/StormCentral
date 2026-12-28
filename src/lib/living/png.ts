/**
 * Just enough PNG for the living map's pictures (lib/server/living.ts): those NOAA's and NASA's map services send are
 * taken apart, and gray ones put together. Server only, and with nothing but Node: the desktop app's server has no
 * picture library.
 */
import { promisify } from "node:util";
import { deflate, inflate } from "node:zlib";

const [pack, unpack] = [promisify(deflate), promisify(inflate)];

/**
 * Work in slices: whoever goes through a large picture calls this after each row. After SLICE_MS it lets everything else
 * have its turn, because the same process hands out warnings.
 */
const SLICE_MS = 10;
export function slices(): () => Promise<void> | void {
  let begun = performance.now();
  return () => {
    if (performance.now() - begun < SLICE_MS) return;
    return new Promise((go) => setImmediate(() => ((begun = performance.now()), go())));
  };
}

export interface Picture {
  width: number;
  height: number;
  /** 1: gray, or the number of a color in `palette`; 3: red, green, blue; 4: with alpha. */
  channels: 1 | 3 | 4;
  data: Uint8Array;
  /** Red, green, blue for each number. */
  palette?: Uint8Array;
  /** How opaque each color of the palette is; those past its end are opaque. */
  alpha?: Uint8Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, Picture["channels"]> = { 0: 1, 2: 3, 3: 1, 6: 4 };
/** The largest picture we ask for has 10 million pixels. */
const MOST_PIXELS = 12_000_000;

export async function readPng(b: Uint8Array): Promise<Picture> {
  if (SIGNATURE.some((v, i) => b[i] !== v)) throw new Error("Not a PNG");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let [width, height, channels] = [0, 0, 1 as Picture["channels"]];
  let palette: Uint8Array | undefined;
  let alpha: Uint8Array | undefined;
  const parts: Uint8Array[] = [];
  for (let p = 8; p + 12 <= b.length; ) {
    const length = dv.getUint32(p);
    const kind = String.fromCharCode(b[p + 4]!, b[p + 5]!, b[p + 6]!, b[p + 7]!);
    const at = p + 8;
    if (at + length + 4 > b.length) throw new Error("The PNG is cut off");
    if (kind === "IHDR") {
      width = dv.getUint32(at);
      height = dv.getUint32(at + 4);
      const known = CHANNELS[b[at + 9]!];
      if (b[at + 8] !== 8 || !known || b[at + 12]) throw new Error("Not a kind of PNG we read");
      channels = known;
      if (!width || !height || width * height > MOST_PIXELS) throw new Error("The PNG has the wrong size");
    } else if (kind === "PLTE") palette = b.slice(at, at + length);
    else if (kind === "tRNS") alpha = b.slice(at, at + length);
    else if (kind === "IDAT") parts.push(b.subarray(at, at + length));
    else if (kind === "IEND") break;
    p = at + length + 4;
  }
  const row = width * channels;
  const raw = await unpack(Buffer.concat(parts), { maxOutputLength: (row + 1) * height + 1 });
  if (!width || raw.length < (row + 1) * height) throw new Error("The PNG is cut off");
  const data = new Uint8Array(row * height);
  const pause = slices();
  for (let y = 0; y < height; y++) {
    await pause();
    const filter = raw[y * (row + 1)]!;
    const from = y * (row + 1) + 1;
    const to = y * row;
    for (let i = 0; i < row; i++) {
      const left = i >= channels ? data[to + i - channels]! : 0;
      const up = y ? data[to + i - row]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = y && i >= channels ? data[to + i - row - channels]! : 0;
        const [a, c, d] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = a <= c && a <= d ? left : c <= d ? up : corner;
      } else if (filter) throw new Error("Not a PNG we read");
      data[to + i] = raw[from + i]! + guess;
    }
  }
  return { width, height, channels, data, ...(palette && { palette }), ...(alpha && { alpha }) };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function chunk(kind: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(body.length + 12);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = kind.charCodeAt(i);
  out.set(body, 8);
  let c = 0xffffffff;
  for (let i = 4; i < body.length + 8; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8);
  dv.setUint32(body.length + 8, (c ^ 0xffffffff) >>> 0);
  return out;
}

/** A gray picture in 16 steps: softly shaded ground needs no more, and it's a third of the size. */
export async function writeGray16(data: Uint8Array, width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const row = Math.ceil(width / 2);
  const raw = new Uint8Array((row + 1) * height);
  const pause = slices();
  for (let y = 0; y < height; y++) {
    await pause();
    for (let x = 0; x < width; x++) raw[y * (row + 1) + 1 + (x >> 1)]! |= Math.round(data[y * width + x]! / 17) << (x & 1 ? 0 : 4);
  }
  const head = new Uint8Array(13);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  head[8] = 4;
  const parts = [Uint8Array.from(SIGNATURE), chunk("IHDR", head), chunk("IDAT", await pack(raw, { level: 9 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The same picture smaller, each new pixel the average of those it covers. `by`: how many to a side. */
export async function shrink(data: Uint8Array, width: number, height: number, by: number): Promise<Uint8Array> {
  const [w, h] = [Math.floor(width / by), Math.floor(height / by)];
  const out = new Uint8Array(w * h);
  const pause = slices();
  for (let y = 0; y < h; y++) {
    await pause();
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) sum += data[(y * by + j) * width + x * by + i]!;
      out[y * w + x] = Math.round(sum / (by * by));
    }
  }
  return out;
}
