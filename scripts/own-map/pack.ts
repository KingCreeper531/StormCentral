/** Trims tiles and packs them, in as many threads as the machine has cores. This file runs in the main thread and, started again by itself, in each worker. */
import { createHash } from "node:crypto";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { gunzipSync, gzipSync } from "node:zlib";
import { CELL_ZOOM, HOUSE_ZOOM, numbersId, SINGLE_ZOOM, type Cell } from "../../src/lib/own-map/cells";
import { tileId, tileOf, writeFile } from "../../src/lib/own-map/pmtiles";
import { OSM_CREDIT, OVERTURE_CREDIT, PLATES } from "../../src/lib/own-map/style";
import { trimHouses, trimTile } from "../../src/lib/own-map/trim";
import { unnamed, withCreeks, type Creek } from "./creeks";
import { PLATE_ZOOMS, platesIn } from "./plates";
import type { SourceTile } from "./source";

export type Job =
  /** Tiles by themselves; `below` has those of the next zoom inside them, where their big towns are needed, `numbered` those of zoom 10, for the highways' plates. */
  | { kind: "tiles"; tiles: SourceTile[]; below?: SourceTile[]; numbered?: SourceTile[] }
  /** One square's streets (`last`: tiles that stand in for the closer zoom too, with all it draws), or for the world outside the US the tiles farther out in a square of `zoom`. */
  | { kind: "streets"; cell: Cell; zoom?: number; tiles: SourceTile[]; last?: number[]; creeks?: Creek[] }
  /** One square's houses and numbers. */
  | { kind: "houses"; cell: Cell; tiles: SourceTile[]; addresses: SourceTile[] };

export interface Packed {
  files: { id: number; data: Uint8Array }[];
  tiles: number;
  houses: number;
  numbers: number;
  /** House numbers whose license isn't public domain. */
  left: number;
  /** Tiles with so many houses that people live close together there (TOWN_HOUSES). */
  towns?: number[];
}

export const TOWN_HOUSES = 100;

/** How wide a tile is on the ground, m. */
function sideOf(id: number): number {
  const [z, , y] = tileOf(id);
  return 40_075_017 / 2 ** z / Math.cosh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z));
}

const zip = (b: Uint8Array) => gzipSync(b, { level: 9 });
const same = (b: Uint8Array) => createHash("sha1").update(b).digest("base64");

function bounds([x, y]: Cell, zoom: number = CELL_ZOOM): [number, number, number, number] {
  const n = 2 ** zoom;
  const lon = (v: number) => (v / n) * 360 - 180;
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)];
}

/** A file of the map's tiles in a square of `zoom`. */
function mapFile(tiles: SourceTile[], cell: Cell, zoom?: number): Uint8Array {
  const zooms = tiles.map((t) => tileOf(t.id)[0]);
  const info = { minZoom: Math.min(...zooms), maxZoom: Math.max(...zooms), bounds: bounds(cell, zoom), metadata: { attribution: OSM_CREDIT, vector_layers: ["water", "boundaries", "landuse", "roads", "places", "pois", PLATES].map((id) => ({ id, fields: {} })) } };
  return writeFile(tiles, info, zip, same);
}

/** Trimmed tiles farther out than the streets, all of one square of zoom 6, in one file (packPath). */
export function packFar(tiles: SourceTile[]): Uint8Array {
  const [z, x, y] = tileOf(tiles[0]!.id);
  return mapFile([...tiles].sort((a, b) => a.id - b.id), [x >> (z - SINGLE_ZOOM), y >> (z - SINGLE_ZOOM)], SINGLE_ZOOM);
}

export function pack(job: Job): Packed {
  const out: Packed = { files: [], tiles: 0, houses: 0, numbers: 0, left: 0 };
  if (job.kind !== "houses") {
    const under = new Map((job.kind === "tiles" ? job.below : undefined)?.map((t) => [t.id, t.data]));
    const numbered = new Map<number, { dx: number; dy: number; tile: Uint8Array }[]>();
    for (const t of (job.kind === "tiles" ? job.numbered : undefined) ?? []) {
      const [z, x, y] = tileOf(t.id);
      const by = z - tileOf(job.tiles[0]!.id)[0];
      const id = tileId(z - by, x >> by, y >> by);
      numbered.set(id, [...(numbered.get(id) ?? []), { dx: x % 2 ** by, dy: y % 2 ** by, tile: gunzipSync(t.data) }]);
    }
    const last = new Set(job.kind === "streets" ? job.last : undefined);
    const creeks = job.kind === "streets" && job.creeks?.length ? unnamed(job.creeks, job.tiles, job.cell) : [];
    const trimmed = job.tiles.map(({ id, data }) => {
      const [z, x, y] = tileOf(id);
      const below = [0, 1, 2, 3].flatMap((i) => {
        const [dx, dy] = [i & 1, i >> 1];
        const tile = under.size ? under.get(tileId(z + 1, x * 2 + dx, y * 2 + dy)) : undefined;
        return tile ? [{ dx, dy, tile: gunzipSync(tile) }] : [];
      });
      return { id, data: zip(trimTile(gunzipSync(data), last.has(id) ? z + 1 : z, below, creeks.length ? (water) => withCreeks(water, creeks, (job as { cell: Cell }).cell, z, x, y) : undefined, PLATE_ZOOMS.includes(z) ? platesIn(z, numbered.get(id) ?? []) : [])) };
    });
    out.tiles = trimmed.length;
    if (job.kind === "tiles") out.files = trimmed;
    else if (trimmed.length) out.files = [{ id: 0, data: mapFile(trimmed, job.cell, job.zoom) }];
    return out;
  }
  const addresses = new Map(job.addresses.map((t) => [t.id, t.data]));
  const buildings = new Map(job.tiles.map((t) => [t.id, t.data]));
  const packed: SourceTile[] = [];
  const apart: SourceTile[] = [];
  for (const id of [...new Set([...buildings.keys(), ...addresses.keys()])].sort((a, b) => a - b)) {
    const [b, a] = [buildings.get(id), addresses.get(id)];
    const { tile, numberTile, houses, numbers, left } = trimHouses(b ? gunzipSync(b) : null, a ? gunzipSync(a) : null, sideOf(id));
    if (houses >= TOWN_HOUSES) (out.towns ??= []).push(id);
    out.houses += houses;
    out.numbers += numbers;
    out.left += left;
    if (tile.length) packed.push({ id, data: zip(tile) });
    if (numberTile.length) apart.push({ id: numbersId(id), data: zip(numberTile) });
  }
  out.tiles = packed.length;
  packed.push(...apart.sort((a, b) => a.id - b.id));
  if (packed.length) {
    const info = { minZoom: HOUSE_ZOOM, maxZoom: HOUSE_ZOOM, bounds: bounds(job.cell), metadata: { attribution: OVERTURE_CREDIT, vector_layers: ["buildings", "housenumber"].map((id) => ({ id, fields: {} })) } };
    out.files = [{ id: 0, data: writeFile(packed, info, zip, same) }];
  }
  return out;
}

/** Runs jobs in `size` threads of the script itself; with 0, right here. */
export class Packers {
  private idle: Worker[] = [];
  private all: Worker[] = [];
  private queue: { job: Job; done: (p: Packed) => void; failed: (e: unknown) => void }[] = [];
  constructor(size: number, script: URL) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(script);
      this.all.push(w);
      this.idle.push(w);
    }
  }
  run(job: Job): Promise<Packed> {
    if (!this.all.length) return Promise.resolve().then(() => pack(job));
    return new Promise((done, failed) => {
      this.queue.push({ job, done, failed });
      this.next();
    });
  }
  private next() {
    const w = this.queue.length ? this.idle.pop() : undefined;
    if (!w) return;
    const { job, done, failed } = this.queue.shift()!;
    const end = () => {
      w.off("message", ok);
      w.off("error", bad);
    };
    const ok = (m: { packed: Packed } | { error: string }) => {
      end();
      this.idle.push(w);
      if ("error" in m) failed(new Error(m.error));
      else done(m.packed);
      this.next();
    };
    const bad = (e: unknown) => {
      end();
      failed(e);
    };
    w.on("message", ok);
    w.on("error", bad);
    w.postMessage(job);
  }
  close = () => Promise.all(this.all.map((w) => w.terminate()));
}

if (!isMainThread && parentPort) {
  const port = parentPort;
  port.on("message", (job: Job) => {
    try {
      const packed = pack(job);
      port.postMessage({ packed }, packed.files.filter((f) => f.data.byteLength === f.data.buffer.byteLength).map((f) => f.data.buffer as ArrayBuffer));
    } catch (err) {
      port.postMessage({ error: String((err as Error).stack ?? err) });
    }
  });
}
