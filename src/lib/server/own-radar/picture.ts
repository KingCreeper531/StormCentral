import "server-only";
import { promisify } from "node:util";
import { deflate, deflateRawSync, inflateRawSync } from "node:zlib";
import { cleaning } from "@/lib/radar/own/clean";
import { CLEAR, dbzOfLevel, FAR_CLEAR, UNSEEN } from "@/lib/radar/own/levels";
import { ELSEWHERE, FAR as FAR_ALPHA, OWN_TILE } from "@/lib/radar/own/tiles";
import { IT_BOX, inItaly } from "@/lib/radar/own/italy";
import { NOAA_DBZ } from "@/lib/radar/noaa-dbz";
import { turn } from "./hdf5";
import type { OwnSource, Side } from "./source";

/**
 * A picture of radar levels (radar/own/levels.ts), cleaned and packed, and the map's tiles from it. The server has two
 * cores and the warnings to answer for: everything here is done in short turns, and what's kept is packed again, about a
 * megabyte a picture.
 */

const packPng = promisify(deflate) as (data: Uint8Array, options: { level: number }) => Promise<Buffer>;

const BLOCK = 256;
/** What a zoomed-out map is drawn from: 1, 2, 4, 8 km a pixel. */
const STEPS = 4;

interface Sheet {
  width: number;
  height: number;
  cols: number;
  /** Squares of BLOCK by BLOCK, packed; a number where all of one is the same. */
  blocks: (Uint8Array | number)[];
}

type Shape = Pick<OwnSource, "width" | "height" | "toPicture" | "box" | "blind">;

export interface Picture {
  of: Shape;
  sheets: Sheet[];
  /** Bytes it takes up. */
  size: number;
}

/** Half the size: the strongest of four, so that a small storm stays on a map of the whole continent; seen if two of them are. */
function halved(px: Uint8Array, w: number, h: number): Uint8Array {
  const [W, H] = [w >> 1, h >> 1];
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * 2 * w + x * 2;
      const a = px[i]!;
      const b = px[i + 1]!;
      const c = px[i + w]!;
      const d = px[i + w + 1]!;
      if (a === b && a === c && a === d) {
        out[y * W + x] = a;
        continue;
      }
      const most = Math.max(a, b, c, d);
      out[y * W + x] = most > FAR_CLEAR || +(a > 0) + +(b > 0) + +(c > 0) + +(d > 0) >= 2 ? most : UNSEEN;
    }
  return out;
}

const square = new Uint8Array(BLOCK * BLOCK);
async function sheetOf(px: Uint8Array, width: number, height: number): Promise<Sheet> {
  const cols = Math.ceil(width / BLOCK);
  const blocks: (Uint8Array | number)[] = [];
  for (let r = 0; r * BLOCK < height; r++)
    for (let c = 0; c < cols; c++) {
      const b = square.fill(0);
      for (let y = 0; y < BLOCK && r * BLOCK + y < height; y++) {
        const at = (r * BLOCK + y) * width;
        b.set(px.subarray(at + c * BLOCK, at + Math.min(width, (c + 1) * BLOCK)), y * BLOCK);
      }
      let i = 1;
      while (i < b.length && b[i] === b[0]) i++;
      // A third of a millisecond each: on zlib's own threads handing them over and back costs more than that. Copied,
      // because what zlib returns, however short, holds on to the 16 KB it was written in.
      blocks.push(i === b.length ? b[0]! : new Uint8Array(deflateRawSync(b, { level: 1 })));
      if (c % 4 === 3) await turn();
    }
  return { width, height, cols, blocks };
}

/** Cleans a picture's levels and packs them for the map. `radars`: where those stand that it's made from. What's in `px` afterwards is of no use. */
export async function pictureOf(of: Shape, px: Uint8Array, radars: readonly (readonly [number, number])[] | null): Promise<Picture> {
  const clean = cleaning(px, of.width, radars);
  while (!clean.next().done) await turn();
  if (of.blind) {
    for (let i = 0; i < px.length; i++) if (px[i]! <= FAR_CLEAR && of.blind(i)) px[i] = UNSEEN;
    await turn();
  }
  let [w, h] = [of.width, of.height];
  const sheets: Sheet[] = [];
  for (let i = 0; i < STEPS; i++) {
    if (i) {
      px = halved(px, w, h);
      [w, h] = [w >> 1, h >> 1];
      await turn();
    }
    sheets.push(await sheetOf(px, w, h));
  }
  return { of, sheets, size: sheets.reduce((n, s) => n + s.blocks.reduce<number>((m, b) => m + (typeof b === "number" ? 8 : b.length), 0), 0) };
}

/** Between these the places are worked out; in between a straight line is right to a fraction of a pixel. */
const MESH = 16;

/** Gray stripes, the next hour's estimate has the same for what nobody knows (`hatch` in nowcast.ts). How see-through they are tells them from echoes (EU_SOLID). */
const [NONE, STRIPE, BETWEEN, FAR, OTHER] = [0, 1, 2, 3, 4];
const GRAY = 0x88929c;

/** A byte of the picture is the number of its color: NOAA's, for the same dBZ. */
const COLORS = (() => {
  const rgb = Buffer.alloc(256 * 3);
  const alpha = Buffer.alloc(256, 255);
  alpha[NONE] = 0;
  alpha[STRIPE] = 0xb0;
  alpha[BETWEEN] = 0x28;
  // Nobody can see it; the words read it (stripes.ts).
  alpha[FAR] = FAR_ALPHA;
  alpha[OTHER] = ELSEWHERE;
  rgb.writeUIntBE(GRAY, STRIPE * 3, 3);
  rgb.writeUIntBE(GRAY, BETWEEN * 3, 3);
  // The cleaning leaves nothing as faint as these would be.
  for (let level = 5; level < 256; level++) {
    const stop = NOAA_DBZ[Math.max(0, Math.min(NOAA_DBZ.length - 1, Math.round(dbzOfLevel(level) - NOAA_DBZ[0]!.value)))]!;
    rgb.writeUIntBE(parseInt(stop.color.slice(1), 16), level * 3, 3);
  }
  return { rgb, alpha };
})();

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function part(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}
const HEAD = (() => {
  const d = Buffer.alloc(13);
  d.writeUInt32BE(OWN_TILE, 0);
  d.writeUInt32BE(OWN_TILE, 4);
  d.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part("IHDR", d), part("PLTE", COLORS.rgb), part("tRNS", COLORS.alpha)]);
})();
const END = part("IEND", Buffer.alloc(0));

/** Italy's side of the line in squares of a fiftieth of a degree, worked out once: asking for each pixel of a tile would take longer than drawing it. */
const italian = (() => {
  const STEP = 50;
  const [w, s, e, n] = IT_BOX;
  const [cols, rows] = [Math.ceil((e - w) * STEP), Math.ceil((n - s) * STEP)];
  let grid: Uint8Array | null = null;
  return (lat: number, lon: number): boolean => {
    grid ??= Uint8Array.from({ length: cols * rows }, (_, i) => +inItaly(s + (Math.floor(i / cols) + 0.5) / STEP, w + ((i % cols) + 0.5) / STEP));
    const [r, c] = [Math.floor((lat - s) * STEP), Math.floor((lon - w) * STEP)];
    return r >= 0 && c >= 0 && r < rows && c < cols && grid[r * cols + c] === 1;
  };
})();

/** A tile of the map (Web Mercator, OWN_TILE pixels) as a PNG, or null when nothing of the picture is on it. */
export async function tileOf(picture: Picture, z: number, x: number, y: number, side?: Side | null): Promise<Buffer | null> {
  const { width, height, toPicture } = picture.of;
  const n = OWN_TILE * 2 ** z;
  const lonAt = (px: number) => (px / n) * 360 - 180;
  const latAt = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / n))) * 180) / Math.PI;
  const colAt = (lon: number) => Math.round(((lon + 180) / 360) * n);
  const rowAt = (lat: number) => Math.round(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const M = OWN_TILE / MESH + 1;
  const mesh = new Float64Array(M * M * 2);
  const at = [0, 0];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let j = 0; j < M; j++) {
    const lat = latAt(y * OWN_TILE + j * MESH);
    for (let i = 0; i < M; i++) {
      toPicture(lat, lonAt(x * OWN_TILE + i * MESH), at);
      mesh.set(at, (j * M + i) * 2);
      [x0, y0, x1, y1] = [Math.min(x0, at[0]!), Math.min(y0, at[1]!), Math.max(x1, at[0]!), Math.max(y1, at[1]!)];
    }
  }
  const [bw, bs, be, bn] = picture.of.box;
  // Past the picture nobody looks either, as far as the source's box goes.
  const inBox = { x0: Math.max(0, colAt(bw) - x * OWN_TILE), x1: Math.min(OWN_TILE, colAt(be) - x * OWN_TILE), y0: Math.max(0, rowAt(bn) - y * OWN_TILE), y1: Math.min(OWN_TILE, rowAt(bs) - y * OWN_TILE) };
  const beside = !(x1 > 0 && y1 > 0 && x0 < width && y0 < height);
  if (beside && !(inBox.x0 < inBox.x1 && inBox.y0 < inBox.y1)) return null;
  // The finest one with no more than two of its pixels to one on the tile.
  const step = Math.max(0, Math.min(STEPS - 1, Math.floor(Math.log2(Math.max(1, ((x1 - x0) / OWN_TILE) * 1.2)))));
  const sheet = picture.sheets[step]!;
  const open = new Map<number, Uint8Array | number>();
  const raw = Buffer.alloc((OWN_TILE + 1) * OWN_TILE);
  let any = false;
  let last = -1;
  let block: Uint8Array | number = UNSEEN;
  const scale = 1 / 2 ** step;
  // Counted over the whole map, so that they go on from one tile to the next.
  const shift = ((x + y) * OWN_TILE) % 9;
  const stripe = (px: number, py: number) => ((px + py + shift) % 9 < 2 ? STRIPE : BETWEEN);
  for (let py = 0; py < OWN_TILE; py++) {
    const j = py >> 4;
    const fy = ((py & 15) + 0.5) / MESH;
    const row = py * (OWN_TILE + 1) + 1;
    for (let i = 0; i < M - 1; i++) {
      const a = (j * M + i) * 2;
      const b = a + M * 2;
      const lx = mesh[a]! + (mesh[b]! - mesh[a]!) * fy;
      const ly = mesh[a + 1]! + (mesh[b + 1]! - mesh[a + 1]!) * fy;
      const dx = (mesh[a + 2]! + (mesh[b + 2]! - mesh[a + 2]!) * fy - lx) / MESH;
      const dy = (mesh[a + 3]! + (mesh[b + 3]! - mesh[a + 3]!) * fy - ly) / MESH;
      for (let k = 0; k < MESH; k++) {
        const cx = Math.floor((lx + dx * (k + 0.5)) * scale);
        const cy = Math.floor((ly + dy * (k + 0.5)) * scale);
        const px = i * MESH + k;
        if (!(cx >= 0 && cy >= 0 && cx < sheet.width && cy < sheet.height)) {
          if (px >= inBox.x0 && px < inBox.x1 && py >= inBox.y0 && py < inBox.y1) {
            raw[row + px] = stripe(px, py);
            any = true;
          }
          continue;
        }
        const id = (cy >> 8) * sheet.cols + (cx >> 8);
        if (id !== last) {
          last = id;
          const had = open.get(id);
          if (had !== undefined) block = had;
          else {
            const packed = sheet.blocks[id]!;
            block = typeof packed === "number" ? packed : inflateRawSync(packed);
            open.set(id, block);
          }
        }
        const v = typeof block === "number" ? block : block[(cy & 255) * BLOCK + (cx & 255)]!;
        if (v === CLEAR) continue;
        raw[row + px] = v === UNSEEN ? stripe(px, py) : v === FAR_CLEAR ? FAR : v;
        any = true;
      }
    }
  }
  if (side) {
    const lons = Array.from({ length: OWN_TILE }, (_, px) => lonAt(x * OWN_TILE + px + 0.5));
    for (let py = 0; py < OWN_TILE; py++) {
      const lat = latAt(y * OWN_TILE + py + 0.5);
      const row = py * (OWN_TILE + 1) + 1;
      for (let px = 0; px < OWN_TILE; px++)
        if (italian(lat, lons[px]!) !== (side === "italy")) {
          raw[row + px] = OTHER;
          any = true;
        }
    }
  }
  if (!any) return null;
  return Buffer.concat([HEAD, part("IDAT", await packPng(raw, { level: 4 })), END]);
}
