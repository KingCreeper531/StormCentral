/**
 * Small creeks OpenStreetMap doesn't have, or has without a name, for the streets' tiles: from the US Geological Survey,
 * prepared once by ./creeks.py. They lie in tiles people load anyway, as streams like any other.
 */
import { gunzipSync } from "node:zlib";
import { CELL_ZOOM, SINGLE_ZOOM, type Cell } from "../../src/lib/own-map/cells";
import { readTile, type Feature } from "../../src/lib/own-map/mvt";
import { tileOf } from "../../src/lib/own-map/pmtiles";
import type { SourceTile } from "./source";
import type { Store } from "./store";

export const CREEKS_FOLDER = "creeks-1";
/** A name, how long the whole creek is (km), where it begins here and the way from point to point, in steps of 1/32768 of the square of zoom 10. */
export type Creek = [name: string, km: number, ...steps: number[]];
/** By square of zoom 10, "x-y". */
export type Creeks = Record<string, Creek[]>;
type Point = [x: number, y: number];

const SIDE = 32_768;
const EXTENT = 4096;
/** Creeks are in the tiles from here on; those that are LONG (km) a zoom earlier. */
const FIRST_ZOOM = 12;
const LONG = 10;
/** A creek of the same name this close (steps, about 700 m) is the same one. */
const CLOSE = 640;
/** The zoom whose names are looked at: the first with all of them. */
const NAMED_ZOOM = 14;
/** Lines go on this far past a tile's edge, and may be this far off, in the tile's own steps. */
const EDGE = 64;
const OFF = 3;

export async function creeksIn(store: Pick<Store, "get">, [x, y]: Cell): Promise<Creeks> {
  const data = await store.get(`${CREEKS_FOLDER}/${x >> (CELL_ZOOM - SINGLE_ZOOM)}-${y >> (CELL_ZOOM - SINGLE_ZOOM)}.json.gz`);
  return data ? (JSON.parse(new TextDecoder().decode(data[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data) : data)) as Creeks) : {};
}

/** The lines of a shape. */
export function linesOf(shape: Uint8Array): Point[][] {
  const out: Point[][] = [];
  let [i, x, y] = [0, 0, 0];
  const int = () => {
    for (let [v, k] = [0, 1]; ; k *= 128) {
      const b = shape[i++]!;
      v += (b & 127) * k;
      if (b < 128) return v;
    }
  };
  const step = () => {
    const n = int();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  while (i < shape.length) {
    const command = int();
    if ((command & 7) === 7) continue;
    for (let n = command >> 3; n > 0; n--) {
      x += step();
      y += step();
      if ((command & 7) === 1) out.push([[x, y]]);
      else out.at(-1)!.push([x, y]);
    }
  }
  return out;
}

export function shapeOf(lines: readonly Point[][]): Uint8Array {
  const out: number[] = [];
  let [x, y] = [0, 0];
  const int = (n: number) => {
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
    out.push(n);
  };
  const to = (p: Point) => {
    for (const d of [p[0] - x, p[1] - y]) int(d < 0 ? -d * 2 - 1 : d * 2);
    [x, y] = p;
  };
  for (const line of lines) {
    int(9);
    to(line[0]!);
    int((line.length - 1) * 8 + 2);
    line.slice(1).forEach(to);
  }
  return Uint8Array.from(out);
}

const SHORT: Record<string, string> = { ck: "creek", cr: "creek", crk: "creek", br: "branch", fk: "fork", r: "river", riv: "river" };
/** Written the same way: "Bear Cr." is Bear Creek. */
const plain = (name: string) => name.toLowerCase().replace(/['’.]/g, "").split(/[^\p{L}\d]+/u).map((w) => SHORT[w] ?? w).join(" ");

function pointsOf([, , x, y, ...steps]: Creek): Point[] {
  const out: Point[] = [[x!, y!]];
  for (let i = 0; i < steps.length; i += 2) out.push([(x! += steps[i]!), (y! += steps[i + 1]!)]);
  return out;
}

/** Along a line, a point at least every `gap`. */
function* along(line: readonly Point[], gap: number): Generator<Point> {
  yield line[0]!;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
    for (let k = 1; k <= n; k++) yield [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
  }
}

/** The creeks of a square that its tiles don't name. */
export function unnamed(creeks: readonly Creek[], tiles: readonly SourceTile[], [cx, cy]: Cell): Creek[] {
  const there = new Set<string>();
  const wanted = new Set(creeks.map(([name]) => plain(name)));
  const at = (name: string, x: number, y: number) => `${name} ${Math.floor(x / CLOSE)} ${Math.floor(y / CLOSE)}`;
  for (const { id, data } of tiles) {
    const [z, x, y] = tileOf(id);
    if (z !== NAMED_ZOOM) continue;
    const size = SIDE / 2 ** (z - CELL_ZOOM);
    for (const l of readTile(gunzipSync(data), (n) => n === "water"))
      for (const f of l.features) {
        const names = [f.props.name, f.props["name:en"]].filter(Boolean).map((n) => plain(String(n))).filter((n) => wanted.has(n));
        if (!names.length || f.type === 0) continue;
        for (const line of linesOf(f.shape))
          for (const [px, py] of along(line, (l.extent * CLOSE) / size)) for (const n of names) there.add(at(n, x * size - cx * SIDE + (px / l.extent) * size, y * size - cy * SIDE + (py / l.extent) * size));
      }
  }
  if (!there.size) return [...creeks];
  return creeks.filter((c) => {
    const name = plain(c[0]);
    let [near, all] = [0, 0];
    for (const [x, y] of along(pointsOf(c), CLOSE)) {
      all++;
      if ([-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => there.has(at(name, x + dx * CLOSE, y + dy * CLOSE))))) near++;
    }
    return near * 2 < all;
  });
}

/** The parts of a line inside a tile with its edge. */
function inTile(line: readonly Point[]): Point[][] {
  const [low, high] = [-EDGE, EXTENT + EDGE];
  const out: Point[][] = [];
  let open = false;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    let [from, to] = [0, 1];
    for (const d of [0, 1] as const) {
      const way = b[d] - a[d];
      if (!way) {
        if (a[d] < low || a[d] > high) to = -1;
        continue;
      }
      const [s, t] = [(low - a[d]) / way, (high - a[d]) / way];
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    if (from >= to) {
      open = false;
      continue;
    }
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (!open || from > 0) out.push([at(from)]);
    out.at(-1)!.push(at(to));
    open = to === 1;
  }
  return out;
}

/** Fewer points, none left out that is further than OFF from the line, and whole numbers. */
function simpler(line: readonly Point[]): Point[] {
  const keep = new Set([0, line.length - 1]);
  const todo: [number, number][] = [[0, line.length - 1]];
  for (let part = todo.pop(); part; part = todo.pop()) {
    const [a, b] = part;
    const [[ax, ay], [bx, by]] = [line[a]!, line[b]!];
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    let [far, at] = [OFF * OFF, -1];
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [line[i]![0] - ax, line[i]![1] - ay];
      const t = long ? Math.min(1, Math.max(0, (x * (bx - ax) + y * (by - ay)) / long)) : 0;
      const d = (x - t * (bx - ax)) ** 2 + (y - t * (by - ay)) ** 2;
      if (d > far) [far, at] = [d, i];
    }
    if (at > 0) {
      keep.add(at);
      todo.push([a, at], [at, b]);
    }
  }
  const out = [...keep].sort((a, b) => a - b).map((i): Point => [Math.round(line[i]![0]), Math.round(line[i]![1])]);
  return out.filter((p, i) => !i || p[0] !== out[i - 1]![0] || p[1] !== out[i - 1]![1]);
}

const lengthOf = (line: readonly Point[]) => line.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0);

/** The names of the points along some lines, to be found by how near they are. */
class Near {
  private readonly at = new Map<string, string>();
  constructor(private readonly reach: number) {}
  private key = (x: number, y: number, dx = 0, dy = 0) => `${Math.floor(x / this.reach) + dx} ${Math.floor(y / this.reach) + dy}`;
  add(line: readonly Point[], name: string) {
    for (const [x, y] of along(line, this.reach)) this.at.set(this.key(x, y), name);
  }
  /** Within one reach for certain, and never beyond two. */
  name(x: number, y: number): string | undefined {
    for (const [dx, dy] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
      const name = this.at.get(this.key(x, y, dx, dy));
      if (name !== undefined) return name;
    }
    return undefined;
  }
}

/** A line of the map and one of the survey this close (steps, about 80 m) are the same water. */
const SAME = 70;
/** A side stream runs along the creek for a moment where they meet: a name is only for what does so longer (steps, about 400 m). */
const STRETCH = 340;

/**
 * The waters of a tile of the streets, with a square's creeks in them. Where the map has a line without a name along a
 * creek, that line gets the name; the rest is drawn as the survey has it.
 */
export function withCreeks(water: readonly Feature[], creeks: readonly Creek[], [cx, cy]: Cell, z: number, x: number, y: number): Feature[] {
  if (z < FIRST_ZOOM - 1 || !creeks.length) return [...water];
  const f = 2 ** (z - CELL_ZOOM);
  const scale = (EXTENT * f) / SIDE;
  const mine = creeks.filter((c) => z >= FIRST_ZOOM || c[1] >= LONG).flatMap((c) => inTile(pointsOf(c).map(([px, py]) => [px * scale - (x - cx * f) * EXTENT, py * scale - (y - cy * f) * EXTENT])).map((line) => [c[0], line] as const));
  if (!mine.length) return [...water];

  const bare = (w: Feature) => w.type === 2 && !w.props.name && (w.props.kind === "stream" || w.props.kind === "river" || w.props.kind === "canal");
  const lines = new Near(SAME * scale);
  const old = water.filter(bare).map((w) => [w, linesOf(w.shape)] as const);
  for (const [, all] of old) for (const line of all) if (line.length > 1) lines.add(line, "");
  const drawn = new Map<string, Point[][]>();
  const named = new Near(SAME * scale);
  let some = false;
  for (const [name, line] of mine) {
    let [near, all] = [0, 0];
    for (const [px, py] of along(line, SAME * scale)) {
      all++;
      if (lines.name(px, py) !== undefined) near++;
    }
    if (near >= all * 0.6) {
      named.add(line, name);
      some = true;
    } else drawn.set(name, [...(drawn.get(name) ?? []), line]);
  }
  const out = water.filter((w) => !bare(w));
  const put = (props: Feature["props"], all: readonly Point[][]) => {
    const good = all.map(simpler).filter((l) => l.length > 1);
    if (good.length) out.push({ type: 2, props, shape: shapeOf(good) });
  };
  for (const [w, all] of old) {
    if (!some) {
      out.push(w);
      continue;
    }
    // Cut where the name changes.
    const pieces = new Map<string, Point[][]>();
    for (const line of all) {
      const names = line.map(([px, py]) => named.name(px, py) ?? "");
      const runs: { name: string; from: number; to: number }[] = [];
      names.forEach((name, i) => (runs.at(-1)?.name === name ? (runs.at(-1)!.to = i) : runs.push({ name, from: i, to: i })));
      for (const r of runs) {
        const part = line.slice(r.from, Math.min(line.length, r.to + 2));
        const name = r.name && lengthOf(part) >= STRETCH * scale ? r.name : "";
        const list = pieces.get(name) ?? [];
        // Goes on from the piece before it, when that has the same name after all.
        const last = list.at(-1);
        if (last && last.at(-1) === part[0]) last.push(...part.slice(1));
        else list.push(part);
        pieces.set(name, list);
      }
    }
    for (const [name, parts] of pieces) put(name ? { ...w.props, name } : w.props, parts);
  }
  for (const [name, all] of drawn) put({ kind: "stream", name }, all);
  return out;
}
