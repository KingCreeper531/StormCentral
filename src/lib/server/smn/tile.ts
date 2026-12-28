/** Map squares out of SMN's radar pictures: each place from the radar nearest to it, in SMN's own colors. */
import { crc32, deflateSync } from "node:zlib";
import { decodePng } from "../png";
import { CLEAR, ECHO, look, OUTSIDE, UNKNOWN } from "./look";

/** One radar's picture, laid out as their viewer does: evenly between its corners on the usual web map. */
export interface Seen {
  /** [west, south, east, north]. */
  corners: readonly [number, number, number, number];
  size: number;
  rgba: Uint8Array;
  says: Uint8Array;
}

export const seenIn = (file: Uint8Array, corners: Seen["corners"]): Seen => {
  const p = decodePng(file);
  return { corners, size: p.width, rgba: p.rgba, says: look(p) };
};

const SIZE = 256;
const xOf = (lon: number) => (lon + 180) / 360;
const yOf = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
/** What isn't known is striped in gray: neither rain nor dry. */
const GRAY = [110, 116, 128, 150] as const;

/** The square's pixels, four bytes each; null when no radar in the list sees any of it. */
export function square(all: readonly Seen[], z: number, x: number, y: number): Uint8Array | null {
  const n = 2 ** z * SIZE;
  const boxes = all.map((s) => {
    const [w, so, e, no] = s.corners;
    const [x0, x1, y0, y1] = [xOf(w), xOf(e), yOf(no), yOf(so)];
    return { s, x0, y0, sx: s.size / (x1 - x0), sy: s.size / (y1 - y0), mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
  }).filter((b) => (x * SIZE) / n < b.x0 + b.s.size / b.sx && ((x + 1) * SIZE) / n > b.x0 && (y * SIZE) / n < b.y0 + b.s.size / b.sy && ((y + 1) * SIZE) / n > b.y0);
  if (!boxes.length) return null;
  const out = new Uint8Array(SIZE * SIZE * 4);
  let any = false;
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const [px, py] = [(x * SIZE + i + 0.5) / n, (y * SIZE + j + 0.5) / n];
      let [best, near, from] = [OUTSIDE as number, Infinity, null as { s: Seen; at: number } | null];
      for (const b of boxes) {
        const [u, v] = [Math.floor((px - b.x0) * b.sx), Math.floor((py - b.y0) * b.sy)];
        if (u < 0 || v < 0 || u >= b.s.size || v >= b.s.size) continue;
        const at = v * b.s.size + u;
        const says = b.s.says[at]!;
        if (says === OUTSIDE) continue;
        // Where the nearer one doesn't know, the other one may.
        const d = (px - b.mx) ** 2 + (py - b.my) ** 2 + (says === UNKNOWN ? 1 : 0);
        if (d < near) [best, near, from] = [says, d, { s: b.s, at }];
      }
      if (!from) continue;
      any = true;
      if (best === CLEAR) continue;
      const o = 4 * (j * SIZE + i);
      if (best === ECHO) out.set(from.s.rgba.subarray(4 * from.at, 4 * from.at + 4), o);
      else if ((i + j) % 8 < 4) out.set(GRAY, o);
    }
  return any ? out : null;
}

export function encodePng(rgba: Uint8Array, width = SIZE, height = SIZE): Uint8Array<ArrayBuffer> {
  const part = (type: string, data: Uint8Array) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, "latin1");
    b.set(data, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array((4 * width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(4 * width * y, 4 * width * (y + 1)), (4 * width + 1) * y + 1);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part("IHDR", head), part("IDAT", deflateSync(raw, { level: 6 })), part("IEND", new Uint8Array())]));
}
