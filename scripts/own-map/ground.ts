/**
 * Builds our own heights of the ground in the US (src/lib/map/own-ground.ts has the layout and the reasons), once, on many
 * machines at the same time (.github/workflows/own-map-world.yml with "ground"). Each does its share square of zoom 7 by
 * square, notes what is done, and goes on there when it's started again. The last step counts everything and only then
 * writes ground.json, which is what the app looks for.
 */
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { cleanElevation } from "../../src/lib/map/elevation";
import { GROUND_FOLDER, GROUND_ZOOMS, groundFile, hasGround, listsFile, readLists, type GroundNote } from "../../src/lib/map/own-ground";
import { part } from "../../src/lib/map/ground-first";
import { coverOf, type Cell } from "../../src/lib/own-map/cells";
import { readHeader, tileId, writeFile } from "../../src/lib/own-map/pmtiles";
import { each, json, readJson } from "./build";
import { again, ask, Refused } from "./net";
import type { Store } from "./store";

/** The most it may weigh: a little over the 25 GB that were agreed to. */
export const MOST_GROUND_BYTES = 25.5e9;
const FREE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const SIZE = 256;
/** Steps the heights are rounded to, meters: finer than a shaded slope shows at that zoom. */
const step = (z: number) => (z <= 10 ? 1 : z <= 12 ? 0.5 : 0.25);
/** A tile of the closest zoom is left out when the one before is this close (m) for all but one dot in a hundred. */
const FLAT_M = 1;
/** Alaska goes to zoom 12, like the free tiles, and is drawn larger from there: its zoom 13 alone would weigh a quarter of everything. Rows of zoom 10 above this one (50.7 degrees north) are Alaska. */
const ALASKA_ROWS = 344;

/** RGBA in, WebP out, and a picture's bytes in, RGBA out: sharp, handed in so that tests need none. */
export interface Pictures {
  read: (png: Uint8Array) => Promise<Uint8ClampedArray>;
  write: (px: Uint8ClampedArray) => Promise<Uint8Array>;
}
export interface GroundTools {
  store: Store;
  pictures: Pictures;
  /** The free tile, or null where there is none. */
  get: (z: number, x: number, y: number) => Promise<Uint8Array | null>;
  log: (line: string) => void;
  now: () => number;
}

export const freeTile: GroundTools["get"] = (z, x, y) =>
  again(async () => new Uint8Array(await (await ask(`${FREE}/${z}/${x}/${y}.png`)).arrayBuffer())).catch((err: unknown) => (err instanceof Refused && (err.status === 404 || err.status === 403) ? null : Promise.reject(err)));

interface Done {
  files: number;
  bytes: number;
  tiles: number;
  /** Tiles left out as flat. */
  flat: number;
}
const NONE: Done = { files: 0, bytes: 0, tiles: 0, flat: 0 };
const plus = (a: Done, b: Done): Done => ({ files: a.files + b.files, bytes: a.bytes + b.bytes, tiles: a.tiles + b.tiles, flat: a.flat + b.flat });

/** What there is to do: "top", and the squares of zoom 7 with their squares of zoom 10, the fullest first. */
export function groundSteps(cells: readonly Cell[]): { id: string; cells: Cell[] }[] {
  const by = new Map<string, Cell[]>();
  for (const c of cells) {
    const id = `${c[0] >> 3}-${c[1] >> 3}`;
    by.set(id, [...(by.get(id) ?? []), c]);
  }
  return [...[...by].map(([id, cells]) => ({ id, cells })).sort((a, b) => b.cells.length - a.cells.length || a.id.localeCompare(b.id)), { id: "top", cells: [] }];
}
/** Dealt out like cards, there and back, so that all have about as much. */
export const groundShare = <T>(all: readonly T[], i: number, n: number): T[] => all.filter((_, k) => (Math.floor(k / n) % 2 ? n - 1 - (k % n) : k % n) === i);

const value = (px: Uint8ClampedArray, i: number) => (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;

export function rounded(px: Uint8ClampedArray, meters: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px.length);
  const s = meters * 256;
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.floor((value(px, i) + s / 2) / s) * s;
    out[i] = v >> 16;
    out[i + 1] = (v >> 8) & 255;
    out[i + 2] = v & 255;
    out[i + 3] = 255;
  }
  return out;
}

/** Whether the app may draw a quarter of the tile before larger instead of this one. */
export function isFlat(px: Uint8ClampedArray, parent: Uint8ClampedArray, ox: number, oy: number): boolean {
  const guess = part(parent, SIZE, 1, ox, oy);
  let off = 0;
  const most = (SIZE * SIZE) / 100;
  for (let i = 0; i < px.length; i += 4) if (Math.abs(value(px, i) - value(guess, i)) > FLAT_M * 256 && ++off > most) return false;
  return true;
}

const same = (b: Uint8Array) => createHash("sha1").update(b).digest("base64");
const zip = (b: Uint8Array) => gzipSync(b, { level: 9 });
const parts = (folder: string) => `${folder}/parts/`;

async function doStep(step_: { id: string; cells: Cell[] }, cover: ReturnType<typeof coverOf>, folder: string, { store, pictures, get }: GroundTools): Promise<Done> {
  let done = NONE;
  const one = async (z: number, x: number, y: number): Promise<Uint8ClampedArray | null> => {
    const png = await get(z, x, y);
    if (!png) return null;
    const px = await pictures.read(png);
    cleanElevation(px, SIZE, { z, x, y });
    return rounded(px, step(z));
  };
  const pack = async (path: string, tiles: { id: number; data: Uint8Array }[], minZoom: number, maxZoom: number) => {
    if (!tiles.length) return;
    const data = writeFile(tiles.sort((a, b) => a.id - b.id), { minZoom, maxZoom, bounds: [-180, -85, 180, 85], metadata: { attribution: "Mapzen Terrain Tiles on AWS (SRTM, USGS 3DEP, GMTED, ETOPO1)", format: "webp, terrarium" } }, zip, same);
    // The writer is one for vector tiles: these are WebP, and not packed again.
    data[98] = 1;
    data[99] = 4;
    await store.put({ path: `${folder}/${path}`, type: "file", data });
    done = plus(done, { files: 1, bytes: data.length, tiles: tiles.length, flat: 0 });
  };
  const simple = async (list: [number, number, number][], path: string) => {
    const tiles: { id: number; data: Uint8Array }[] = [];
    await each(list, 16, async ([z, x, y]) => {
      const px = await one(z, x, y);
      if (px) tiles.push({ id: tileId(z, x, y), data: await pictures.write(px) });
    });
    await pack(path, tiles, list[0]![0], list.at(-1)![0]);
  };
  if (step_.id === "top") {
    const list = GROUND_ZOOMS.top.flatMap((z) => Array.from({ length: 4 ** z }, (_, i): [number, number, number] => [z, i % 2 ** z, i >> z]).filter((t) => hasGround(cover, ...t)));
    await simple(list, "top.bin");
    return done;
  }
  const [sx, sy] = step_.id.split("-").map(Number) as [number, number];
  const far = GROUND_ZOOMS.far.flatMap((z) => {
    const n = 2 ** (z - 7);
    return Array.from({ length: n * n }, (_, i): [number, number, number] => [z, sx * n + (i % n), sy * n + Math.floor(i / n)]).filter((t) => hasGround(cover, ...t));
  });
  await simple(far, groundFile(7, sx, sy));
  await each(step_.cells, 3, async ([cx, cy]) => {
    const tiles: { id: number; data: Uint8Array }[] = [];
    let flat = 0;
    const add = async (z: number, x: number, y: number, px: Uint8ClampedArray) => void tiles.push({ id: tileId(z, x, y), data: await pictures.write(px) });
    await each([0, 1, 2, 3], 4, async (i) => {
      const [x, y] = [cx * 2 + (i & 1), cy * 2 + (i >> 1)];
      const px = await one(11, x, y);
      if (px) await add(11, x, y, px);
    });
    await each(Array.from({ length: 16 }, (_, i) => i), 4, async (i) => {
      const [x, y] = [cx * 4 + (i & 3), cy * 4 + (i >> 2)];
      const parent = await one(12, x, y);
      if (!parent) return;
      await add(12, x, y, parent);
      if (cy < ALASKA_ROWS) return;
      await each([0, 1, 2, 3], 4, async (k) => {
        const [ox, oy] = [k & 1, k >> 1];
        const px = await one(13, x * 2 + ox, y * 2 + oy);
        if (!px || isFlat(px, parent, ox, oy)) flat++;
        else await add(13, x * 2 + ox, y * 2 + oy, px);
      });
    });
    await pack(groundFile(11, cx * 2, cy * 2), tiles, 11, cy < ALASKA_ROWS ? 12 : 13);
    done = plus(done, { ...NONE, flat });
  });
  return done;
}

async function allDone(folder: string, store: Store): Promise<Record<string, Done>> {
  const all: Record<string, Done> = {};
  for (const f of await store.list(parts(folder))) Object.assign(all, await readJson<Record<string, Done>>(store, f.path));
  return all;
}

function checkFolder(folder: string) {
  if (!GROUND_FOLDER.test(folder)) throw new Error(`Not a folder of heights: ${folder}`);
}

/** One share. True when all of it is done. */
export async function buildGround(folder: string, cells: readonly Cell[], i: number, n: number, until: number, tools: GroundTools, most = MOST_GROUND_BYTES): Promise<boolean> {
  checkFolder(folder);
  const { store, log, now } = tools;
  if ((await readJson<GroundNote>(store, "ground.json"))?.folder === folder) throw new Error(`${folder} is in use: it's never written over`);
  const mine = `${parts(folder)}${i}.json`;
  const share = (await readJson<Record<string, Done>>(store, mine)) ?? {};
  const before = await allDone(folder, store);
  const cover = coverOf(cells);
  const left = groundShare(groundSteps(cells), i, n).filter((s) => !before[s.id]);
  let bytes = Object.values(before).reduce(plus, NONE).bytes / n;
  let failed = 0;
  for (const [k, s] of left.entries()) {
    if (now() > until) {
      log(`Time is up with ${left.length - k} squares to go`);
      return false;
    }
    if (bytes > (most / n) * 2) throw new Error(`More than twice this share of what it may weigh: ${(bytes / 1e9).toFixed(2)} GB`);
    try {
      const began = now();
      share[s.id] = await doStep(s, cover, folder, tools);
      bytes += share[s.id]!.bytes;
      await store.put(json(mine, share));
      log(`${k + 1}/${left.length} ${s.id}: ${s.cells.length} squares, ${(share[s.id]!.bytes / 1e6).toFixed(1)} MB, ${Math.round((now() - began) / 1000)} s`);
    } catch (err) {
      log(`${s.id} didn't work: ${String((err as Error)?.message ?? err)}`);
      if (++failed >= 5) return false;
    }
  }
  return !failed;
}

/** The lists of a square's files in one (readLists), from how each of them begins. */
export function packLists(files: readonly (readonly [name: string, start: Uint8Array])[]): Uint8Array {
  const lists = files.map(([name, start]) => {
    const h = readHeader(start);
    return { name, at: h.dataOffset, list: gunzipSync(start.subarray(h.rootOffset, h.rootOffset + h.rootLength)) };
  });
  return zip(Buffer.concat([Buffer.from(`${JSON.stringify(lists.map((l) => [l.name, l.at, l.list.length]))}\n`), ...lists.map((l) => l.list)]));
}

/** Writes the lists of all files in a folder, one file for each square of zoom 7. `start`: how a file begins, START_BYTES of it. */
export async function writeGroundLists(folder: string, { store, log }: Pick<GroundTools, "store" | "log">, start: (path: string) => Promise<Uint8Array>): Promise<number> {
  checkFolder(folder);
  const by = new Map<string, string[]>();
  for (const { path } of await store.list(`${folder}/`)) {
    const name = path.slice(folder.length + 1);
    const m = /^([fc])\/(\d+)-(\d+)\.bin$/.exec(name);
    if (!m) continue;
    const square = listsFile(m[1] === "f" ? 7 : 10, Number(m[2]), Number(m[3]))!;
    by.set(square, [...(by.get(square) ?? []), name]);
  }
  let bytes = 0;
  await each([...by].sort(([a], [b]) => a.localeCompare(b)), 4, async ([square, names]) => {
    const files: [string, Uint8Array][] = [];
    await each(names, 12, async (name) => void files.push([name, await start(`${folder}/${name}`)]));
    const data = packLists(files.sort(([a], [b]) => a.localeCompare(b)));
    // Read back as the app does before it counts.
    if (readLists(gunzipSync(data)).size !== names.length) throw new Error(`${square} doesn't have all lists`);
    await store.put({ path: `${folder}/${square}`, type: "file", data });
    bytes += data.length;
  });
  log(`${by.size} files of lists, ${(bytes / 1e6).toFixed(1)} MB`);
  return by.size;
}

/** Counts everything, and puts it in use when it's whole and not too heavy. `trial`: only counts. */
export async function finishGround(folder: string, cells: readonly Cell[], { store, log }: Pick<GroundTools, "store" | "log">, trial = false, most = MOST_GROUND_BYTES): Promise<boolean> {
  checkFolder(folder);
  const done = await allDone(folder, store);
  const missing = groundSteps(cells).filter((s) => !done[s.id]);
  const total = Object.values(done).reduce(plus, NONE);
  const there = (await store.list(`${folder}/`)).filter((f) => f.path.endsWith(".bin") && !f.path.startsWith(`${folder}/i/`));
  const bytes = there.reduce((n, f) => n + f.size, 0);
  log(`${folder}: ${total.files} files, ${(total.bytes / 1e9).toFixed(2)} GB, ${total.tiles} tiles, ${total.flat} flat ones left out`);
  const wrong = [
    ...(missing.length ? [`${missing.length} squares aren't done`] : []),
    ...(there.length !== total.files || bytes !== total.bytes ? [`the storage has ${there.length} files with ${bytes} bytes instead of ${total.files} with ${total.bytes}`] : []),
    ...(bytes > most ? [`${(bytes / 1e9).toFixed(2)} GB are more than agreed`] : []),
  ];
  if (wrong.length) {
    log(`Not put in use: ${wrong.join("; ")}`);
    return false;
  }
  if (!trial) {
    await writeGroundLists(folder, { store, log }, async (path) => {
      const data = await store.get(path);
      if (!data) throw new Error(`${path} is gone`);
      return data;
    });
    await store.put(json("ground.json", { version: 1, folder, cover: coverOf(cells) } satisfies GroundNote));
    log(`${folder} is in use`);
  }
  return true;
}
