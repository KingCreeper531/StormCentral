import "server-only";
import { inflateSync } from "node:zlib";

export interface Pixels {
  width: number;
  height: number;
  /** Four bytes a pixel: red, green, blue, alpha. */
  rgba: Uint8Array;
}

/**
 * A small 8-bit, non-interlaced PNG as pixels, for the pictures map servers
 * answer with: palette (with tRNS), RGBA, RGB, grey+alpha or grey. Throws on
 * anything else, and on anything over a million pixels.
 */
export function decodePng(png: Uint8Array): Pixels {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let width = 0;
  let height = 0;
  let colorType = -1;
  let plte: Buffer | null = null;
  let trns: Buffer | null = null;
  const idat: Buffer[] = [];
  for (let i = 8; i + 8 <= buf.length; ) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    const data = buf.subarray(i + 8, i + 8 + len);
    i += 12 + len;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      colorType = data[9]!;
      if (depth !== 8 || data[12] !== 0) throw new Error("unsupported PNG (needs 8-bit, non-interlaced)");
    } else if (type === "PLTE") plte = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  const bpp = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
  if (!bpp || !width || !height || width * height > 1 << 20) throw new Error("unsupported PNG");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  if (raw.length < (stride + 1) * height) throw new Error("truncated PNG");
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start]!;
    const line = Uint8Array.from(raw.subarray(start + 1, start + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp]! : 0;
      const b = prev[x]!;
      const c = x >= bpp ? prev[x - bpp]! : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = (line[x]! + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const px = x * bpp;
      const v = line[px]!;
      if (colorType === 3) {
        rgba[at] = plte?.[v * 3] ?? 0;
        rgba[at + 1] = plte?.[v * 3 + 1] ?? 0;
        rgba[at + 2] = plte?.[v * 3 + 2] ?? 0;
        rgba[at + 3] = trns && v < trns.length ? trns[v]! : 255;
      } else {
        const color = colorType === 2 || colorType === 6;
        rgba[at] = v;
        rgba[at + 1] = color ? line[px + 1]! : v;
        rgba[at + 2] = color ? line[px + 2]! : v;
        rgba[at + 3] = colorType === 6 ? line[px + 3]! : colorType === 4 ? line[px + 1]! : 255;
      }
    }
    prev = line;
  }
  return { width, height, rgba };
}
