/**
 * Makes what "Norman, OK" and "Lake Thunderbird, OK" come from (src/lib/place-search/data/names.bin): the outlines of the
 * towns, counties and named waters of the United States, cut into half-degree squares and simplified to about 100 m.
 * The browser gets the square a position is in and finds the name itself. Run it as build.ts says.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { MARGIN_STEPS, SQUARE, SQUARE_STEPS, squareOf, type Outline } from "../../src/lib/place-search/squares";
import { censusName, waterName } from "./census-names";
import { getSources, getWater, shapes, zipLines } from "./sources";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/place-search/run.mjs build-names <folder for the downloads>");
const from = getSources(path.resolve(dir));
const OUT = path.join(import.meta.dirname, "../../src/lib/place-search/data/names.bin");

const MARGIN = (MARGIN_STEPS / SQUARE_STEPS) * SQUARE;
type Ring = Float64Array;
interface Square { towns: Outline[]; counties: Outline[]; waters: Outline[] }
const squares = new Map<number, Square>();

/** Douglas and Peucker's way: leaves out the points that move the line by less than `metres`. */
function simplify(ring: Ring, metres: number): Ring {
  const n = ring.length / 2;
  if (n < 5) return ring;
  const squash = Math.cos((ring[1]! * Math.PI) / 180);
  const limit = metres / 111_200;
  const keep = new Uint8Array(n);
  // A ring begins where it ends: its farthest point from there is the second fixed one.
  let far = 0;
  let most = -1;
  for (let i = 1; i < n - 1; i++) {
    const d = ((ring[2 * i]! - ring[0]!) * squash) ** 2 + (ring[2 * i + 1]! - ring[1]!) ** 2;
    if (d > most) {
      most = d;
      far = i;
    }
  }
  keep[0] = keep[far] = keep[n - 1] = 1;
  const todo: [number, number][] = [[0, far], [far, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const ax = ring[2 * a]! * squash;
    const ay = ring[2 * a + 1]!;
    const dx = ring[2 * b]! * squash - ax;
    const dy = ring[2 * b + 1]! - ay;
    const len = dx * dx + dy * dy;
    let worst = limit * limit;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = ring[2 * i]! * squash - ax;
      const py = ring[2 * i + 1]! - ay;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at > 0) {
      keep[at] = 1;
      todo.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(ring[2 * i]!, ring[2 * i + 1]!);
  return Float64Array.from(out);
}

/** What of a ring lies on one side of a line (Sutherland and Hodgman's way). `axis` 0: longitude, 1: latitude. */
function half(ring: number[], axis: 0 | 1, limit: number, above: boolean): number[] {
  const out: number[] = [];
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = ring[2 * i + axis]!;
    const b = ring[2 * j + axis]!;
    const inA = above ? a >= limit : a <= limit;
    const inB = above ? b >= limit : b <= limit;
    if (inA) out.push(ring[2 * i]!, ring[2 * i + 1]!);
    if (inA !== inB) {
      const t = (limit - a) / (b - a);
      const p = [ring[2 * i]! + t * (ring[2 * j]! - ring[2 * i]!), ring[2 * i + 1]! + t * (ring[2 * j + 1]! - ring[2 * i + 1]!)];
      p[axis] = limit;
      out.push(p[0]!, p[1]!);
    }
  }
  return out;
}

function areaKm2(ring: ArrayLike<number>): number {
  const n = ring.length / 2;
  let a = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) a += ring[2 * j]! * ring[2 * i + 1]! - ring[2 * i]! * ring[2 * j + 1]!;
  return (Math.abs(a) / 2) * 111.2 ** 2 * Math.cos((ring[1]! * Math.PI) / 180);
}

/** Cuts an area into the squares it touches. */
function lay(layer: keyof Square, name: string, state: string, rings: Ring[], metres: number, smallest: number) {
  const cut = new Map<number, number[][]>();
  for (const whole of rings) {
    if (areaKm2(whole) < smallest) continue;
    const ring = simplify(whole, metres);
    if (ring.length < 8) continue;
    let w = 180, e = -180, s = 90, n = -90;
    for (let i = 0; i < ring.length; i += 2) {
      w = Math.min(w, ring[i]!);
      e = Math.max(e, ring[i]!);
      s = Math.min(s, ring[i + 1]!);
      n = Math.max(n, ring[i + 1]!);
    }
    for (let y = Math.floor((s - MARGIN) / SQUARE); y * SQUARE - MARGIN < n; y++) {
      const band = half(half([...ring], 1, y * SQUARE - MARGIN, true), 1, (y + 1) * SQUARE + MARGIN, false);
      if (band.length < 6) continue;
      for (let x = Math.floor((w - MARGIN) / SQUARE); x * SQUARE - MARGIN < e; x++) {
        const piece = half(half(band, 0, x * SQUARE - MARGIN, true), 0, (x + 1) * SQUARE + MARGIN, false);
        if (piece.length < 6) continue;
        const flat: number[] = [];
        let px = 0;
        let py = 0;
        for (let i = 0; i < piece.length; i += 2) {
          const gx = Math.round(((piece[i]! - x * SQUARE) / SQUARE) * SQUARE_STEPS);
          const gy = Math.round(((piece[i + 1]! - y * SQUARE) / SQUARE) * SQUARE_STEPS);
          if (flat.length && gx === px && gy === py) continue;
          flat.push(gx - px, gy - py);
          px = gx;
          py = gy;
        }
        if (flat.length < 6) continue;
        const id = squareOf(y * SQUARE + SQUARE / 2, x * SQUARE + SQUARE / 2);
        const list = cut.get(id);
        if (list) list.push(flat);
        else cut.set(id, [flat]);
      }
    }
  }
  for (const [id, pieces] of cut) {
    let square = squares.get(id);
    if (!square) squares.set(id, (square = { towns: [], counties: [], waters: [] }));
    square[layer].push([name, state, pieces]);
  }
}

/* ---------- Counties ---------- */

for (const { is, rings } of shapes(from.countyBounds)) lay("counties", is.NAMELSAD!, is.STUSPS!, rings, 150, 0.05);

/* ---------- Cities, towns and the places the Census names ---------- */

const NEW_YORK = "3651000";
const inState = new Set<string>();
for (const { is, rings } of shapes(from.placeBounds)) {
  if (is.GEOID === NEW_YORK) continue; // its boroughs come below
  const { name, also } = censusName(is.NAMELSAD!);
  inState.add(`${is.STUSPS}|${name}`);
  // "San Buenaventura (Ventura)": what everybody calls it.
  lay("towns", /^(San Buenaventura|El Paso de Robles)$/.test(name) ? also[0]! : name, is.STUSPS!, rings, 120, 0.1);
}

/* Where towns and townships are what people name: all of New England, New York and New Jersey, elsewhere the ones built up like a town. */
const people = new Map<string, number>();
for (const line of readFileSync(from.population, "latin1").split(/\r?\n/)) {
  const c = line.split(",");
  if (c[0] === "061") people.set(c[1]! + c[2]! + c[4]!, Number(c.at(-1)));
}
const TOWNS = new Set("CT MA ME NH RI VT NY NJ".split(" "));
const townships = [...shapes(from.townBounds)].filter(({ is }) => {
  const n = people.get(is.GEOID!) ?? 0;
  const borough = is.STUSPS === "NY" && / borough$/.test(is.NAMELSAD!);
  return borough || (n > 0 && (TOWNS.has(is.STUSPS!) || (n >= 2_500 && n / (Number(is.ALAND) / 1e6) >= 150)));
});
const twice = new Map<string, number>();
for (const { is } of townships) twice.set(`${is.STUSPS}|${is.NAME}`, (twice.get(`${is.STUSPS}|${is.NAME}`) ?? 0) + 1);
const later: Parameters<typeof lay>[] = [];
for (const { is, rings } of townships) {
  const kind = is.NAMELSAD!.slice(is.NAME!.length + 1);
  const key = `${is.STUSPS}|${is.NAME}`;
  // "Cherry Hill, NJ", but "Washington Township, NJ", of which there are several, and "Cranberry Township, PA".
  const township = /township$/.test(kind) && (is.STUSPS !== "NJ" || twice.get(key)! > 1 || inState.has(key));
  const name = is.NAME === "Manhattan" ? "New York" : `${is.NAME}${township && !/ Township$/.test(is.NAME!) ? " Township" : ""}`;
  later.push(["towns", name, is.STUSPS!, rings, 120, 0.1]);
}
// Behind the towns inside them: the first that a point lies in is its name.
for (const l of later) lay(...l);

/* ---------- Lakes, bays and sounds ---------- */

/** Lakes, ponds, reservoirs, bays, sounds and the sea. Rivers aren't: on a bridge in Memphis you're in Memphis. */
const WATER = /^H20(30|40|41|51|53)$/;
/** Many reservoirs have no name in TIGER. The USGS has a point for each: the one in it, or right beside it. */
const lakes = new Map<string, { name: string; lat: number; lon: number }[]>();
{
  let head: string[] = [];
  for await (const lines of zipLines(from.gnis, "domesticnames_national.txt"))
    for (const line of lines) {
      const c = line.replace(/^\uFEFF/, "").split("|");
      if (!head.length) {
        head = c;
        continue;
      }
      const kind = c[head.indexOf("feature_class")];
      const name = c[head.indexOf("feature_name")]!;
      const lat = Number(c[head.indexOf("prim_lat_dec")]);
      const lon = Number(c[head.indexOf("prim_long_dec")]);
      if ((kind !== "Lake" && kind !== "Reservoir") || !lat || /\d|\(historical\)|\bDam\b/.test(name)) continue;
      const key = `${Math.floor(lat * 20)}|${Math.floor(lon * 20)}`;
      const list = lakes.get(key);
      if (list) list.push({ name, lat, lon });
      else lakes.set(key, [{ name, lat, lon }]);
    }
}
/** The words of a lake's name that say which one it is. */
const own = (name: string) => name.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2 && !/^(lakes?|reservoir|pond|the|of|big|little|upper|lower|north|south|east|west)$/.test(w));
/** The USGS's name for a water area; with `like`, only one that has a word in common with it. */
function lakeAt(ring: Ring, like?: string): string | null {
  const words = like ? own(like) : null;
  let w = 180, e = -180, s = 90, n = -90;
  for (let i = 0; i < ring.length; i += 2) {
    w = Math.min(w, ring[i]!);
    e = Math.max(e, ring[i]!);
    s = Math.min(s, ring[i + 1]!);
    n = Math.max(n, ring[i + 1]!);
  }
  if (e - w > 1 || n - s > 1) return null;
  const inside = (lat: number, lon: number) => {
    let odd = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
      if (ring[i + 1]! > lat !== ring[j + 1]! > lat && lon < ((ring[j]! - ring[i]!) * (lat - ring[i + 1]!)) / (ring[j + 1]! - ring[i + 1]!) + ring[i]!) odd = !odd;
    return odd;
  };
  let name: string | null = null;
  let nearest = 0.3 / 111.2;
  for (let y = Math.floor(s * 20 - 0.1); y <= n * 20 + 0.1; y++)
    for (let x = Math.floor(w * 20 - 0.1); x <= e * 20 + 0.1; x++)
      for (const l of lakes.get(`${y}|${x}`) ?? []) {
        if (words && !own(l.name).some((w) => words.includes(w))) continue;
        if (inside(l.lat, l.lon)) return l.name;
        for (let i = 0; i < ring.length; i += 2) {
          const d = Math.hypot(ring[i + 1]! - l.lat, (ring[i]! - l.lon) * 0.77);
          if (d < nearest) {
            nearest = d;
            name = l.name;
          }
        }
      }
  return name;
}
const parts = new Map<string, Ring[]>();
for (const file of getWater(path.resolve(dir)))
  for (const { is, rings } of shapes(file)) {
    if (!WATER.test(is.MTFCC!) || !rings[0]) continue;
    const named = is.FULLNAME && !/\d/.test(is.FULLNAME) ? waterName(is.FULLNAME) : "";
    const name = named || (Number(is.AWATER) > 500_000 ? lakeAt(rings[0]) : null);
    // An arm of a reservoir can have its river's name.
    if (!name || / (River|Creek|Branch|Fork)$/.test(name)) continue;
    // The pieces of a lake in several counties are put together again below; by degrees, as many lakes share a name.
    const key = `${name}|${Math.round(rings[0][1]! / 3)}|${Math.round(rings[0][0]! / 3)}`;
    const list = parts.get(key);
    if (list) list.push(...rings);
    else parts.set(key, [...rings]);
  }
/** Lines that two pieces have in common are where a county ends, not the shore: without them the pieces are one. */
function join(rings: Ring[]): Ring[] {
  if (rings.length < 2) return rings;
  const lines = new Map<string, [string, string]>();
  for (const r of rings)
    for (let i = 0; i + 3 < r.length; i += 2) {
      const a = `${r[i]!.toFixed(6)},${r[i + 1]!.toFixed(6)}`;
      const b = `${r[i + 2]!.toFixed(6)},${r[i + 3]!.toFixed(6)}`;
      if (a === b) continue;
      if (!lines.delete(`${b} ${a}`)) lines.set(`${a} ${b}`, [a, b]);
    }
  const next = new Map<string, string[]>();
  for (const [a, b] of lines.values()) (next.get(a) ?? next.set(a, []).get(a)!).push(b);
  const out: Ring[] = [];
  for (const [first, ends] of next)
    while (ends.length) {
      const ring = [first];
      let at = ends.pop()!;
      while (at !== first) {
        ring.push(at);
        const on = next.get(at)?.pop();
        if (!on) break;
        at = on;
      }
      ring.push(first);
      if (ring.length > 3) out.push(Float64Array.from(ring.flatMap((p) => p.split(",").map(Number))));
    }
  return out;
}
let waters = 0;
// "Puget Sound" before "Salish Sea": the first that a point lies in is its name.
for (const [key, rings] of [...parts].sort(([a], [b]) => Number(/(Sea|Ocean)\|/.test(a)) - Number(/(Sea|Ocean)\|/.test(b)))) {
  const joined = join(rings);
  if (Math.max(0, ...joined.map(areaKm2)) < 1) continue;
  waters++;
  // TIGER has "Thunderbird Lake" for what everybody there calls Lake Thunderbird.
  const name = key.split("|")[0]!;
  const largest = joined.reduce((a, b) => (areaKm2(b) > areaKm2(a) ? b : a));
  const said = /\b(Lakes?|Reservoir|Pond)\b/.test(name) ? lakeAt(largest, name) : null;
  lay("waters", said ?? name, "", joined, 90, 0.1);
}

/* ---------- Writing it: how many squares, each one's number and size, then the squares ---------- */

const ids = [...squares.keys()].sort((a, b) => a - b);
const packed = ids.map((id) => {
  const s = squares.get(id)!;
  return brotliCompressSync(JSON.stringify([s.towns, s.counties, s.waters]), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
});
const head = Buffer.alloc(4 + 8 * ids.length);
head.writeUInt32LE(ids.length, 0);
ids.forEach((id, i) => {
  head.writeUInt32LE(id, 4 + 8 * i);
  head.writeUInt32LE(packed[i]!.length, 8 + 8 * i);
});
const file = Buffer.concat([head, ...packed]);
writeFileSync(OUT, file);
const largest = Math.max(...packed.map((p) => p.length));
console.log(`${ids.length} squares, ${waters} lakes and bays: ${(file.length / 1e6).toFixed(1)} MB, the largest square ${(largest / 1000).toFixed(0)} kB`);
