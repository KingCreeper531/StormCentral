import "server-only";
import { open } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliDecompress, createBrotliDecompress } from "node:zlib";
import type { LatLon } from "../geo";
import { cellOf, KIND, type PlaceList, readList } from "../place-search/format";
import { nameOf } from "../place-search/naming";
import { type FoundPlace, placeSearch } from "../place-search/search";
import { cornerOf, type NameSquare, SQUARE, squareOf, type Town } from "../place-search/squares";

/**
 * Our own place search and the names of positions, from the two files in lib/place-search/data (ARCHITECTURE.md,
 * "Finding places"). Nothing about who asks, or for what, is kept.
 */
const DATA = path.join(process.cwd(), "src/lib/place-search/data");
const unpackFile = promisify(brotliDecompress);

/**
 * Reads it once; when that fails, the next to ask tries again. Kept with the process, not in this module: Next.js makes
 * a copy of the module for each route and one for the start (instrumentation.ts), and each would read the list again.
 */
function once<T>(name: string, make: () => Promise<T>): () => Promise<T> {
  const kept = globalThis as { [key: string]: unknown };
  const key = `stormcentral:${name}`;
  return () =>
    (kept[key] ??= make().catch((err) => {
      kept[key] = undefined;
      throw err;
    })) as Promise<T>;
}

/** More than the list unpacks to. What of it isn't used is never really taken. */
const UNPACKED = 32 * 1024 * 1024;
const PIECE = 64 * 1024;

/**
 * The list unpacked, in one buffer. It is read in small pieces through one other: what a server has taken for a moment,
 * the packed file and copies of the pieces, it mostly keeps.
 */
async function unpackedList(): Promise<Uint8Array> {
  const file = await open(path.join(DATA, "search.br"));
  try {
    // As long as there is room, all that comes out lies one after the other in the first buffer it makes.
    const unpacking = createBrotliDecompress({ chunkSize: UNPACKED });
    let first: Buffer | null = null;
    let length = 0;
    const done = new Promise<void>((ok, fail) => {
      unpacking.on("data", (piece: Buffer) => {
        first ??= piece;
        if (piece.buffer !== first.buffer || piece.byteOffset !== first.byteOffset + length) fail(new Error("The list of places is larger than it may be"));
        length += piece.length;
      });
      unpacking.on("end", ok).on("error", fail);
    });
    done.catch(() => {});
    const packed = Buffer.allocUnsafeSlow(PIECE);
    for (;;) {
      const { bytesRead } = await file.read(packed, 0, PIECE);
      if (!bytesRead) break;
      await Promise.race([new Promise<void>((ok, fail) => unpacking.write(packed.subarray(0, bytesRead), (err) => (err ? fail(err) : ok()))), done]);
    }
    unpacking.end();
    await done;
    const start = first as Buffer | null;
    if (!start) throw new Error("The list of places is empty");
    return new Uint8Array(start.buffer, start.byteOffset, length);
  } finally {
    await file.close();
  }
}

/** After this long without a search the list is let go. */
const QUIET_MS = 10 * 60_000;
interface Kept {
  list?: Promise<{ places: PlaceList; search: ReturnType<typeof placeSearch>; file: Uint8Array }>;
  used: number;
  timer?: NodeJS.Timeout;
}
/** With the process, as above. */
const kept = ((globalThis as { [key: string]: unknown })["stormcentral:places"] ??= { used: 0 }) as Kept;

/**
 * Read at the first search, which takes under a second, and kept while people search: the server hasn't much memory, least
 * of all when a new version starts while it is still being built. Use what it gives at once, not after more waiting.
 */
async function list() {
  kept.used = Date.now();
  kept.list ??= (async () => {
    const file = await unpackedList();
    const places = await readList(file);
    kept.timer ??= setInterval(() => void letGoWhenQuiet(), 60_000).unref();
    return { places, search: placeSearch(places), file };
  })().catch((err) => {
    kept.list = undefined;
    throw err;
  });
  const found = await kept.list;
  kept.used = Date.now();
  return found;
}

/** Whether it was let go. The memory goes back at once, not whenever the garbage is collected next. */
export async function letGoWhenQuiet(now = Date.now()): Promise<boolean> {
  const had = kept.list;
  if (!had || now - kept.used < QUIET_MS) return false;
  kept.list = undefined;
  clearInterval(kept.timer);
  kept.timer = undefined;
  ((await had).file.buffer as ArrayBuffer).transfer(0);
  return true;
}

/** For the tests of what is in the files. */
export const placeData = () => list();

export async function findPlaces(query: string, near: LatLon | null): Promise<FoundPlace[]> {
  return (await list()).search(query, near);
}

/** Where each square's outlines lie in names.bin, which stays on the disk. */
const squares = once("squares", async () => {
  const file = await open(path.join(DATA, "names.bin"));
  const size = Buffer.alloc(4);
  await file.read(size, 0, 4, 0);
  const count = size.readUInt32LE(0);
  const head = Buffer.alloc(8 * count);
  await file.read(head, 0, head.length, 4);
  const at = new Map<number, [start: number, length: number]>();
  let start = 4 + head.length;
  for (let i = 0; i < count; i++) {
    const length = head.readUInt32LE(8 * i + 4);
    at.set(head.readUInt32LE(8 * i), [start, length]);
    start += length;
  }
  return { file, at };
});

type Outlines = [NameSquare["towns"], NameSquare["counties"], NameSquare["waters"]];
async function outlines(square: number): Promise<Outlines> {
  const { file, at } = await squares();
  const where = at.get(square);
  if (!where) return [[], [], []];
  const packed = Buffer.alloc(where[1]);
  await file.read(packed, 0, packed.length, where[0]);
  return JSON.parse((await unpackFile(packed)).toString("utf8")) as Outlines;
}

/** A square's outlines alone, without the towns around it. */
export async function outlinesOf(square: number): Promise<NameSquare> {
  const [towns, counties, waters] = await outlines(square);
  return { towns, counties, waters, near: [] };
}

/** Towns in and right around a square; more than anybody can be nearest to. */
const MOST_TOWNS = 400;
/** Where the square's own towns are too few to measure from, the nearest from these points of it. */
const POINTS = [0, 0.25, 0.5, 0.75, 1];

/** The towns that could name some point of the square: those in it, and for its emptier parts the nearest outside, in its own states too. */
function townsNear(places: PlaceList, square: number, states: string[]): Town[] {
  const corner = cornerOf(square);
  const { kind, weight, cells, lat, lon, region, name, head } = places;
  const where = (cell: number, p: number): LatLon => ({ lat: Math.floor(cell / 360) - 90 + lat(p) / 65_536, lon: (cell % 360) - 180 + lon(p) / 65_536 });
  const own = states.map((s) => head.regions.findIndex((r) => r.cc === "US" && r.short === s));
  // Flat is near enough within a few degrees, and there are hundreds of thousands to measure.
  const squash = Math.cos(((corner.lat + SQUARE / 2) * Math.PI) / 180);
  const eastward = (d: number) => (d > 180 ? d - 360 : d < -180 ? d + 360 : d) * squash;
  const chosen = new Map<number, LatLon>();
  const points = POINTS.flatMap((y) => POINTS.map((x) => ({ lat: corner.lat + y * SQUARE, lon: corner.lon + x * SQUARE })));
  const middle = { lat: corner.lat + SQUARE / 2, lon: corner.lon + SQUARE / 2 };
  // Wider and wider, until there is a town nearer than what hasn't been looked at.
  for (const wide of [1, 3, 6]) {
    const across = Math.min(180, Math.ceil(wide / Math.max(0.05, Math.cos((middle.lat * Math.PI) / 180))));
    const found: { p: number; at: LatLon }[] = [];
    for (let y = Math.max(-90, Math.floor(middle.lat) - wide); y <= Math.min(89, Math.floor(middle.lat) + wide); y++)
      for (let x = -across; x <= across; x++) {
        const cell = cellOf(y, ((Math.floor(middle.lon) + x + 540) % 360) - 180);
        for (let p = cells[cell]!; p < cells[cell + 1]!; p++) if (kind[p] === KIND.place) found.push({ p, at: where(cell, p) });
      }
    const inside = found.filter(({ at }) => Math.abs(at.lat - middle.lat) < SQUARE * 0.7 && Math.abs(at.lon - middle.lon) < SQUARE * 0.7);
    inside.sort((a, b) => weight[b.p]! - weight[a.p]!);
    for (const { p, at } of inside.slice(0, MOST_TOWNS)) chosen.set(p, at);
    let farthest = 0;
    for (const point of points) {
      // The nearest of each size, as a hamlet doesn't stand in for a town, and of each state here (-1: of any).
      for (const [least, state] of [...[0, 60, 80, 100, 140].map((w) => [w, -1] as const), ...own.map((r) => [0, r] as const)]) {
        let best: (typeof found)[number] | null = null;
        let km = Infinity;
        for (const f of found) {
          if (weight[f.p]! < least || (state >= 0 && region(f.p) !== state)) continue;
          const d = Math.hypot(f.at.lat - point.lat, eastward(f.at.lon - point.lon)) * 111.2;
          if (d < km) {
            km = d;
            best = f;
          }
        }
        if (best) chosen.set(best.p, best.at);
        if (!least) farthest = Math.max(farthest, km);
      }
    }
    if (farthest < (wide - 0.5) * 100) break;
  }
  return [...chosen].map(([p, at]) => {
    const r = head.regions[region(p)]!;
    const home = r.cc === "US";
    return [name(p), r.short || (head.countries[r.cc]?.name ?? ""), round(at.lat), round(at.lon), weight[p]!, home ? 1 : 0];
  });
}
const round = (v: number) => Math.round(v * 1000) / 1000;

/** What the browser finds the name of a position in this square with. */
export async function nameSquare(square: number): Promise<NameSquare> {
  const [towns, counties, waters] = await outlines(square);
  const { places } = await list();
  return { towns, counties, waters, near: townsNear(places, square, [...new Set(counties.map((c) => c[1]))]) };
}

/** The name of a position the server has anyway (a report's). */
export async function ownPlaceName(p: LatLon): Promise<string | null> {
  return nameOf(p, await nameSquare(squareOf(p.lat, p.lon)));
}
