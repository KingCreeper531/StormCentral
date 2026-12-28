/**
 * Past tornadoes, as they lie in public/tornadoes: one file for each two degrees, made ahead by scripts/past-tornadoes.
 * Nothing here has a photo, a name, an address or a survey comment, and no single rating of a home:
 * ratings are counted by block, and only where there are at least three and five such blocks touch (withoutHome).
 */
import type { LatLon } from "../geo";

export const SQUARE = 2;
/** Fewer ratings than this in a block or on a stretch could point at one home: they aren't in the files. */
export const FEW = 3;
/** A block's side, metres (about 220 yards). */
export const BLOCK_M = 200;
/** What the widths of a stretch are counted in, metres: coarse, so that its edge points at no home. */
export const STEP_M = 50;
export const M_PER_MI = 1609.344;

/** What a file has for one tornado. Short names: there are some 20,000. */
export interface Packed {
  /** The number of its first entry in NOAA's Storm Events. */
  i: number;
  /** Where it began: the nearest town, and the state's two letters. */
  n: string;
  g: string;
  /** Standard time's hours behind UTC, as the official entry says. */
  z: number;
  /** Start and end, minutes since 1970. */
  d: [number, number];
  /** Rating: 0 to 5, -1 when nothing it met could be rated. */
  r: number;
  /** Miles long and yards wide. */
  l: number;
  w: number;
  /** Official start and end, hundred-thousandths of a degree: lat, lon, lat, lon. */
  a: [number, number, number, number];
  /** What the record says of people: 3 several were killed, 2 one was, 1 some were hurt. Left out: nobody it knows of. */
  h?: 1 | 2 | 3;
  /** How many died and were hurt, as the official entries count them, over all its counties. Left out where they weren't read. */
  c?: [number, number];
  /** The survey's path, where one agrees with the official entry (packLine). */
  p?: string;
  /** Known moments on it: metres from the start, minutes since 1970. */
  t?: [number, number][];
  /** The strongest rating on each of as many equal stretches, "." with fewer than FEW. */
  s?: string;
  /**
   * How far the survey's ratings lie from the path on each of those stretches, to its left and right, in steps of STEP_M:
   * [left, right, left, ...]. A tornado is as wide as `w` at one place only.
   */
  q?: number[];
  /** Blocks: east and north of the path's start in blocks, then how many ratings of EF0, EF1, ... */
  b?: number[][];
  /** The survey team's outlines: rating and ring. */
  o?: [number, string][];
  /** How wide the survey has it, when that's clearly another width. */
  v?: number;
  /** The tornado warnings that stood on its way, as first issued: from, until, outline. */
  u?: [number, number, string][];
  /**
   * For each minute from its start: how many minutes the place it was at had been under a tornado warning without a
   * break, -1 without one. Only the first where the way isn't known.
   */
  k: number[];
}

export interface PastTornado extends Omit<Packed, "p" | "o" | "u" | "a"> {
  start: LatLon;
  end: LatLon;
  path: LatLon[] | null;
  outlines: { rating: number; ring: LatLon[] }[];
  warnings: { from: number; until: number; ring: LatLon[] }[];
}

/**
 * Somebody died and the path is under a mile: a map of it would point at the home. The files have neither its path nor
 * any rating along it, and its place only to about a kilometer; no map shows it, not even as a line.
 */
export const pointsAtHome = (x: { h?: number; l: number }) => (x.h ?? 0) >= 2 && x.l <= 1;

/** Blocks are only shown where so many touch: one alone would be read as somebody's house. */
export const TOGETHER = 5;
/** Where people were hurt or died, ratings along the path are only shown where so many stretches in a row have one. */
export const STRETCHES = 3;

/** The blocks that lie in a group of at least TOGETHER, corners counted. */
export function together(blocks: readonly number[][]): number[][] {
  const at = new Map(blocks.map((b) => [`${b[0]},${b[1]}`, b]));
  const kept = new Set<number[]>();
  const seen = new Set<number[]>();
  for (const first of blocks) {
    if (seen.has(first)) continue;
    seen.add(first);
    const group = [first];
    for (const [x, y] of group)
      for (const dx of [-1, 0, 1])
        for (const dy of [-1, 0, 1]) {
          const b = at.get(`${x! + dx},${y! + dy}`);
          if (b && !seen.has(b)) {
            seen.add(b);
            group.push(b);
          }
        }
    if (group.length >= TOGETHER) for (const b of group) kept.add(b);
  }
  return blocks.filter((b) => kept.has(b));
}

/** A tornado as it may lie in the files: without anything that would point at one home. */
export function withoutHome(x: Packed): Packed {
  if (pointsAtHome(x)) {
    const { p, t, s, q, b, o, v, u, ...rest } = x;
    void [p, t, s, q, b, o, v, u];
    return { ...rest, a: x.a.map((c) => Math.round(c / 1000) * 1000) as Packed["a"], k: x.k.slice(0, 1) };
  }
  const { s: all, q: wide, b, ...rest } = x;
  const blocks = together(b ?? []);
  let [s, q] = [all, wide];
  if (s && x.h) {
    // One stretch by itself, or two, with nothing rated around them, is as good as an address.
    const kept = [...s.matchAll(new RegExp(`[^.]{${STRETCHES},}`, "g"))].map((m) => [m.index, m.index + m[0].length] as const);
    const stays = (i: number) => kept.some(([from, to]) => i >= from && i < to);
    s = [...s].map((c, i) => (stays(i) ? c : ".")).join("");
    q = q?.map((v, i) => (stays(i >> 1) ? v : 0));
    if (!kept.length) s = q = undefined;
  }
  return { ...rest, ...(s && { s, ...(q && { q }) }), ...(blocks.length > 0 && { b: blocks }) };
}

/** Google's polyline: differences of hundred-thousandths of a degree, five bits to a character. */
export function packLine(points: readonly LatLon[]): string {
  let out = "";
  let [y, x] = [0, 0];
  for (const p of points) {
    const [a, b] = [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5)];
    for (const v of [a - y, b - x]) {
      let n = v < 0 ? ~(v << 1) : v << 1;
      while (n >= 0x20) {
        out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
        n >>= 5;
      }
      out += String.fromCharCode(n + 63);
    }
    [y, x] = [a, b];
  }
  return out;
}

export function unpackLine(text: string): LatLon[] {
  const nums: number[] = [];
  let [n, shift] = [0, 0];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 63;
    n |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    nums.push(n & 1 ? ~(n >> 1) : n >> 1);
    n = shift = 0;
  }
  const out: LatLon[] = [];
  let [y, x] = [0, 0];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    y += nums[i]!;
    x += nums[i + 1]!;
    out.push({ lat: y / 1e5, lon: x / 1e5 });
  }
  return out;
}

export const unpack = ({ p, o, u, a, ...rest }: Packed): PastTornado => ({
  ...rest,
  start: { lat: a[0] / 1e5, lon: a[1] / 1e5 },
  end: { lat: a[2] / 1e5, lon: a[3] / 1e5 },
  path: p ? unpackLine(p) : null,
  outlines: (o ?? []).map(([rating, ring]) => ({ rating, ring: unpackLine(ring) })),
  warnings: (u ?? []).map(([from, until, ring]) => ({ from, until, ring: unpackLine(ring) })),
});

/** The names of the squares that may have a tornado within `km` of a place. */
export function squaresNear({ lat, lon }: LatLon, km: number): string[] {
  const [dy, dx] = [km / 111, km / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))];
  const low = (v: number) => Math.floor(v / SQUARE) * SQUARE;
  const out: string[] = [];
  for (let y = low(lat - dy); y <= lat + dy; y += SQUARE) for (let x = low(lon - dx); x <= lon + dx; x += SQUARE) out.push(`${y}_${x}`);
  return out;
}
