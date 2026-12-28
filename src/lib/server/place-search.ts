import "server-only";
import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { promisify } from "node:util";
import { brotliDecompress, createBrotliDecompress } from "node:zlib";
import type { LatLon } from "../geo";
import { type AlsoFile, alsoSearch, joined } from "../place-search/also";
import { cellOf, KIND, type PlaceList, readList } from "../place-search/format";
import { nameOf } from "../place-search/naming";
import { type FoundPlace, placeSearch } from "../place-search/search";
import { nameKey } from "../place-search/text";
import { type NamedAnswer, inState, wholeTown } from "../warned-towns";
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
/** Large, as on a busy server each piece waits its turn: in pieces of 64 KB the list took up to 17 seconds. */
const PIECE = 1024 * 1024;

/**
 * The list unpacked, in one buffer. It is read through one other of 1 MB: what a server has taken for a moment, the whole
 * packed file and copies of the pieces, it mostly keeps.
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

/** Rivers and sights, some 2 MB. Without them the towns are still found. */
async function alsoList(places: PlaceList) {
  try {
    const file = JSON.parse((await unpackFile(await readFile(path.join(DATA, "also.br")))).toString("utf8")) as AlsoFile;
    return alsoSearch(file, places.head.regions);
  } catch (err) {
    console.error("[places] rivers and sights", err);
    return () => [];
  }
}

/** Once read, it stays: the first search after each quiet spell would have to wait for it again. */
const list = once("places", async () => {
  const places = await readList(await unpackedList());
  return { places, ...placeSearch(places), also: await alsoList(places) };
});

const FIRST_MS = 60_000;
const LOOK_MS = 5_000;
const LATEST_MS = 5 * 60_000;
/** Part of the time the server was at work since the last look. */
function workload() {
  let before = performance.eventLoopUtilization();
  return () => {
    const now = performance.eventLoopUtilization();
    const { utilization } = performance.eventLoopUtilization(now, before);
    before = now;
    return utilization;
  };
}
/**
 * Reads the list about a minute after the start, when a new version has the rush of its first visitors behind it, in a
 * moment with little to do, or after five minutes in any case. Who searches before that sets it going at once.
 */
export function readInQuiet(read: () => Promise<unknown> = list, busy = workload()) {
  let waited = FIRST_MS;
  const look = () => {
    if (busy() > 0.5 && waited < LATEST_MS) {
      waited += LOOK_MS;
      setTimeout(look, LOOK_MS).unref();
    } else read().catch((err) => console.error("[places]", err)); // the next search tries again
  };
  // The last few seconds count, not the start.
  setTimeout(() => {
    busy();
    setTimeout(look, LOOK_MS).unref();
  }, FIRST_MS - LOOK_MS).unref();
}

/** For the tests of what is in the files. */
export const placeData = () => list();

export async function findPlaces(query: string, near: LatLon | null): Promise<FoundPlace[]> {
  const { search, townWeight, also } = await list();
  return joined(search(query, near), also(query, near), query, townWeight, near);
}

/** Every town, or part of one, with one of these names in the box: which of two is meant is for who asks (lib/warned-towns). */
export async function placesNamed(names: readonly string[], [west, south, east, north]: readonly [number, number, number, number]): Promise<NamedAnswer> {
  const { places } = await list();
  const { kind, weight, cells, lat, lon, name, region, head } = places;
  const asked = new Map<string, string[]>();
  for (const n of names) for (const key of new Set([n, wholeTown(n), inState(n)?.name ?? n].map(nameKey))) if (key) asked.set(key, [...(asked.get(key) ?? []), n]);
  const out: NamedAnswer = {};
  for (let y = Math.floor(south); y <= Math.floor(north); y++)
    for (let x = Math.floor(west); x <= Math.floor(east); x++) {
      const cell = cellOf(y, x);
      for (let p = cells[cell]!; p < cells[cell + 1]!; p++) {
        if (kind[p] !== KIND.place && kind[p] !== KIND.part) continue;
        const at = { lat: round(y + lat(p) / 65_536), lon: round(x + lon(p) / 65_536) };
        if (at.lat < south || at.lat > north || at.lon < west || at.lon > east) continue;
        const called = name(p);
        for (const n of asked.get(nameKey(called)) ?? []) (out[n] ??= []).push({ name: called, ...at, weight: weight[p]!, state: head.regions[region(p)]?.short ?? "" });
      }
    }
  return out;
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
  const [[towns, counties, waters], { places }] = await Promise.all([outlines(square), list()]);
  return { towns, counties, waters, near: townsNear(places, square, [...new Set(counties.map((c) => c[1]))]) };
}

/** The name of a position the server has anyway (a report's). */
export async function ownPlaceName(p: LatLon): Promise<string | null> {
  return nameOf(p, await nameSquare(squareOf(p.lat, p.lon)));
}
