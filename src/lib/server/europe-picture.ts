import "server-only";
import { promisify } from "node:util";
import { deflate, deflateRawSync, inflate, inflateRawSync } from "node:zlib";
import * as hdf5 from "jsfive";
import { cleaning } from "../radar/europe/clean";
import { CLEAR, dbzOfLevel, EU_HEIGHT, EU_PROJ, EU_WIDTH, FAR_CLEAR, levelOf, toPicture, UNSEEN } from "../radar/europe/grid";
import { EUROPE_SITES } from "../radar/europe/sites";
import { EU_FAR, EU_TILE } from "../radar/europe/tiles";
import { NOAA_DBZ } from "../radar/noaa-dbz";

/**
 * One picture of Europe's radar, from the file OPERA hands out to the tiles of the map (radar/europe/grid.ts says whose
 * it is and on what terms). The server has two cores and the warnings to answer for: everything here is done in short
 * turns, the unpacking on zlib's own threads, and what's kept is packed again, some hundred KB a picture.
 */

const unpack = promisify(inflate);
const packPng = promisify(deflate) as (data: Uint8Array, options: { level: number }) => Promise<Buffer>;
/** Lets whoever waits have their turn. */
const turn = () => new Promise<void>((done) => setImmediate(done));

const NODATA = -9999000;
const UNDETECT = -8888000;
/** A file is 25 blocks of 760 by 880 numbers. Any that claims more isn't one of these. */
const MAX_CHUNK = 8 << 20;

interface Layout {
  _chunk_address: number;
  _chunks: number[];
  _get_chunk_params(): void;
  filter_pipeline: Map<string, unknown>[] | null;
}

interface Chunk {
  at: number;
  size: number;
  row: number;
  col: number;
}

const text = (v: unknown) => String(v ?? "").replace(/\0+$/, "");

/** Where the numbers' blocks lie in the file: HDF5's own tree of them (version 1, node type 1). */
function chunksOf(file: DataView, root: number, dims: number): Chunk[] {
  const out: Chunk[] = [];
  const walk = (node: number, depth: number) => {
    if (depth > 4 || file.getUint32(node, false) !== 0x54524545 || file.getUint8(node + 4) !== 1) throw new Error("not a tree of blocks");
    const level = file.getUint8(node + 5);
    const n = file.getUint16(node + 6, true);
    const step = 8 + dims * 8 + 8;
    for (let i = 0; i < n; i++) {
      const at = node + 24 + i * step;
      const child = Number(file.getBigUint64(at + step - 8, true));
      if (level > 0) walk(child, depth + 1);
      else out.push({ at: child, size: file.getUint32(at, true), row: Number(file.getBigUint64(at + 8, true)), col: Number(file.getBigUint64(at + 16, true)) });
      if (out.length > 1000) throw new Error("too many blocks");
    }
  };
  walk(root, 0);
  return out;
}

/** The levels (grid.ts) of a CIRRUS file, as they come, in `px` (all UNSEEN before). Throws on anything that isn't one. */
export async function readCirrus(bytes: Uint8Array<ArrayBuffer>, px = new Uint8Array(EU_WIDTH * EU_HEIGHT)): Promise<Uint8Array> {
  let data: hdf5.Dataset;
  let layout: Layout;
  try {
    const file = new hdf5.File(bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer, "cirrus.h5");
    data = file.get("dataset1/data1/data") as hdf5.Dataset;
    const what = file.get("dataset1/data1/what").attrs;
    const where = file.get("where").attrs;
    if (text(what.quantity) !== "DBZH" || Number(what.gain) !== 1 || Number(what.offset) !== 0 || Number(what.nodata) !== NODATA || Number(what.undetect) !== UNDETECT) throw new Error("other numbers than we know");
    if (text(where.projdef) !== EU_PROJ || data.shape[0] !== EU_HEIGHT || data.shape[1] !== EU_WIDTH) throw new Error("another map than we know");
    if (data.dtype !== "<f8") throw new Error(`numbers of kind ${String(data.dtype)}`);
    layout = (data as unknown as { _dataobjects: Layout })._dataobjects;
    layout._get_chunk_params();
  } catch (err) {
    // jsfive throws strings and other non-Errors.
    throw new Error(`not a picture of Europe's radar (${err instanceof Error ? err.message : String(err)})`);
  }
  const [rows, cols] = layout._chunks as [number, number];
  if (!(rows * cols * 8 <= MAX_CHUNK) || layout.filter_pipeline?.length !== 1 || layout.filter_pipeline[0]!.get("filter_id") !== 1) throw new Error("not packed the way we know");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let was = NODATA;
  let level = UNSEEN;
  for (const c of chunksOf(view, layout._chunk_address, 3)) {
    const h = Math.min(rows, EU_HEIGHT - c.row);
    const w = Math.min(cols, EU_WIDTH - c.col);
    if (!(h > 0 && w > 0) || c.at + c.size > bytes.length) throw new Error("a block out of place");
    const raw = await unpack(bytes.subarray(c.at, c.at + c.size), { chunkSize: rows * cols * 8 + 64, maxOutputLength: rows * cols * 8 + 64 });
    // An 8-byte number can only be read from an address that divides by eight.
    if (raw.length !== rows * cols * 8 || raw.byteOffset % 8) throw new Error("a block is cut off");
    const v = new Float64Array(raw.buffer, raw.byteOffset, rows * cols);
    for (let y = 0; y < h; y++) {
      const to = (c.row + y) * EU_WIDTH + c.col;
      const from = y * cols;
      for (let x = 0; x < w; x++) {
        const d = v[from + x]!;
        // Neighbors are mostly alike.
        if (d !== was) {
          was = d;
          level = d === UNDETECT ? CLEAR : d > -200 && d < 200 ? levelOf(d) : UNSEEN;
        }
        px[to + x] = level;
      }
    }
    await turn();
  }
  return px;
}

/** Where the radars of a file stand on the picture. One we have no place for doesn't count: around it "far away" is said too often, never too seldom. */
export function radarsIn(bytes: Uint8Array<ArrayBuffer>): (readonly [number, number])[] {
  const nodes = text(new hdf5.File(bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer, "cirrus.h5").get("how").attrs.nodes);
  return [...nodes.matchAll(/[a-z]{5}/g)].flatMap(([name]) => {
    const site = EUROPE_SITES.get(name);
    return site ? [[...toPicture(...site)] as unknown as readonly [number, number]] : [];
  });
}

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

export interface Picture {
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

/** The room a picture is worked on in: 17 MB, used again for the next one. Given back once nobody looks (`tidy`). */
let room: Uint8Array<ArrayBuffer> | null = null;
export const tidy = () => void (room = null);

/** A file cleaned and packed for the map. One at a time: they share the room. */
export async function pictureOf(bytes: Uint8Array<ArrayBuffer>): Promise<Picture> {
  room = room?.fill(UNSEEN) ?? new Uint8Array(EU_WIDTH * EU_HEIGHT);
  let px: Uint8Array = await readCirrus(bytes, room);
  const clean = cleaning(px, EU_WIDTH, radarsIn(bytes));
  while (!clean.next().done) await turn();
  let [w, h] = [EU_WIDTH, EU_HEIGHT];
  const sheets: Sheet[] = [];
  for (let i = 0; i < STEPS; i++) {
    if (i) {
      px = halved(px, w, h);
      [w, h] = [w >> 1, h >> 1];
      await turn();
    }
    sheets.push(await sheetOf(px, w, h));
  }
  return { sheets, size: sheets.reduce((n, s) => n + s.blocks.reduce<number>((m, b) => m + (typeof b === "number" ? 8 : b.length), 0), 0) };
}

/** Between these the places are worked out; in between a straight line is right to a fraction of a pixel. */
const MESH = 16;

/** Gray stripes, the next hour's estimate has the same for what nobody knows (`hatch` in nowcast.ts). How see-through they are tells them from echoes (EU_SOLID). */
const [NONE, STRIPE, BETWEEN, FAR] = [0, 1, 2, 3];
const GRAY = 0x88929c;

/** A byte of the picture is the number of its color: NOAA's, for the same dBZ. */
const COLORS = (() => {
  const rgb = Buffer.alloc(256 * 3);
  const alpha = Buffer.alloc(256, 255);
  alpha[NONE] = 0;
  alpha[STRIPE] = 0xb0;
  alpha[BETWEEN] = 0x28;
  // Nobody can see it; the words read it (stripes.ts).
  alpha[FAR] = EU_FAR;
  rgb.writeUIntBE(GRAY, STRIPE * 3, 3);
  rgb.writeUIntBE(GRAY, BETWEEN * 3, 3);
  // The cleaning leaves nothing as faint as these would be.
  for (let level = 4; level < 256; level++) {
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
  d.writeUInt32BE(EU_TILE, 0);
  d.writeUInt32BE(EU_TILE, 4);
  d.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part("IHDR", d), part("PLTE", COLORS.rgb), part("tRNS", COLORS.alpha)]);
})();
const END = part("IEND", Buffer.alloc(0));

/** A tile of the map (Web Mercator, EU_TILE pixels) as a PNG, or null when nothing of the picture is on it. */
export async function tileOf(picture: Picture, z: number, x: number, y: number): Promise<Buffer | null> {
  const n = EU_TILE * 2 ** z;
  const lonAt = (px: number) => (px / n) * 360 - 180;
  const latAt = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / n))) * 180) / Math.PI;
  const M = EU_TILE / MESH + 1;
  const mesh = new Float64Array(M * M * 2);
  const at = [0, 0];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let j = 0; j < M; j++) {
    const lat = latAt(y * EU_TILE + j * MESH);
    for (let i = 0; i < M; i++) {
      toPicture(lat, lonAt(x * EU_TILE + i * MESH), at);
      mesh.set(at, (j * M + i) * 2);
      [x0, y0, x1, y1] = [Math.min(x0, at[0]!), Math.min(y0, at[1]!), Math.max(x1, at[0]!), Math.max(y1, at[1]!)];
    }
  }
  if (!(x1 > 0 && y1 > 0 && x0 < EU_WIDTH && y0 < EU_HEIGHT)) return null;
  // The finest one with no more than two of its pixels to one on the tile.
  const step = Math.max(0, Math.min(STEPS - 1, Math.floor(Math.log2(Math.max(1, ((x1 - x0) / EU_TILE) * 1.2)))));
  const sheet = picture.sheets[step]!;
  const open = new Map<number, Uint8Array | number>();
  const raw = Buffer.alloc((EU_TILE + 1) * EU_TILE);
  let any = false;
  let last = -1;
  let block: Uint8Array | number = UNSEEN;
  const scale = 1 / 2 ** step;
  for (let py = 0; py < EU_TILE; py++) {
    const j = py >> 4;
    const fy = ((py & 15) + 0.5) / MESH;
    const row = py * (EU_TILE + 1) + 1;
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
        if (cx < 0 || cy < 0 || cx >= sheet.width || cy >= sheet.height) continue;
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
        const px = i * MESH + k;
        // Counted over the whole map, so that they go on from one tile to the next.
        raw[row + px] = v === UNSEEN ? ((px + py + (((x + y) * EU_TILE) % 9)) % 9 < 2 ? STRIPE : BETWEEN) : v === FAR_CLEAR ? FAR : v;
        any = true;
      }
    }
  }
  if (!any) return null;
  return Buffer.concat([HEAD, part("IDAT", await packPng(raw, { level: 4 })), END]);
}
