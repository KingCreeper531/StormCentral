import { groundRange } from "@/lib/pro/nexrad/sweep-read";
import type { Piece } from "@/lib/radar/joined";

/** How the echo in a radar's area moves, m/s. */
export interface Motion {
  east: number;
  north: number;
}

/** Storms are looked for on a grid of 2 km around the radar, out to 240 km. */
const CELL_KM = 2;
const HALF = 120;
const WIDTH = 2 * HALF;
/** The strong part of a storm counts, not the light rain around it: from 20 dBZ, and nothing past 50 any more. */
const FROM = 106;
const UP_TO = 60;
/** The fastest storms move at about 35 m/s. */
const MOST = 40;
/** Fewer cells with echo than this (4 km² each) say nothing, nor do two pictures that hardly match. */
const FEWEST_CELLS = 60;
const ALIKE = 0.5;

/** A scan's echo on the grid, north up. */
function grid(p: Piece): Uint8Array {
  const out = new Uint8Array(WIDTH * WIDTH);
  const km = Float32Array.from({ length: p.nGates }, (_, g) => groundRange(p.firstGateKm + g * p.gateKm, p.elevation) / CELL_KM);
  for (let r = 0; r < p.nRadials; r++) {
    const az = ((p.azimuths[r]! / 10 + 180 / p.nRadials) * Math.PI) / 180;
    const x = Math.sin(az);
    const y = -Math.cos(az);
    for (let g = 0, o = r * p.nGates; g < p.nGates && km[g]! < HALF - 1; g += 2) {
      const v = Math.min(UP_TO, p.data[o + g]! - FROM);
      if (v <= 0) continue;
      const i = ((HALF + y * km[g]!) | 0) * WIDTH + ((HALF + x * km[g]!) | 0);
      if (v > out[i]!) out[i] = v;
    }
  }
  return out;
}

/** Every 2 x 2 cells in one. */
function half(a: Uint8Array, width: number): Uint8Array {
  const w = width >> 1;
  const out = new Uint8Array(w * w);
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const i = 2 * y * width + 2 * x;
      out[y * w + x] = (a[i]! + a[i + 1]! + a[i + width]! + a[i + width + 1]!) >> 2;
    }
  }
  return out;
}

/** How well `a` moved by (dx, dy) cells matches `b`, 0 to 1. */
function match(a: Uint8Array, b: Uint8Array, w: number, dx: number, dy: number): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let y = Math.max(0, dy); y < Math.min(w, w + dy); y++) {
    const from = (y - dy) * w - dx;
    const to = y * w;
    for (let x = Math.max(0, dx), end = Math.min(w, w + dx); x < end; x++) {
      const p = a[from + x]!;
      const q = b[to + x]!;
      ab += p * q;
      aa += p * p;
      bb += q * q;
    }
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** The best shift around (cx, cy), up to `far` cells away. */
function best(a: Uint8Array, b: Uint8Array, w: number, cx: number, cy: number, far: number) {
  const at = { dx: cx, dy: cy, m: -1 };
  for (let dy = cy - far; dy <= cy + far; dy++) {
    for (let dx = cx - far; dx <= cx + far; dx++) {
      const m = match(a, b, w, dx, dy);
      if (m > at.m) Object.assign(at, { dx, dy, m });
    }
  }
  return at;
}

/** Between the steps of three values, the middle one the highest: where the top is, -0.5 to 0.5. */
const between = (l: number, m: number, r: number) => (l - 2 * m + r < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / (l - 2 * m + r))) : 0);

/**
 * How the echo moved between two scans of the same radar, 4 to 12 minutes apart: the shift that puts the earlier one
 * best over the later one. null when there's too little echo, or the two hardly match.
 */
export function motion(before: Piece, now: Piece): Motion | null {
  const seconds = (now.time - before.time) / 1000;
  const a = grid(before);
  const b = grid(now);
  const some = (v: Uint8Array) => v.reduce((n, x) => n + (x ? 1 : 0), 0) >= FEWEST_CELLS;
  if (seconds <= 0 || !some(a) || !some(b)) return null;
  const rough = best(half(a, WIDTH), half(b, WIDTH), HALF, 0, 0, Math.ceil((MOST * seconds) / 1000 / (2 * CELL_KM)));
  const { dx, dy, m } = best(a, b, WIDTH, rough.dx * 2, rough.dy * 2, 1);
  if (m < ALIKE) return null;
  const at = (x: number, y: number) => match(a, b, WIDTH, dx + x, dy + y);
  const perCell = (CELL_KM * 1000) / seconds;
  const east = (dx + between(at(-1, 0), m, at(1, 0))) * perCell;
  const north = -(dy + between(at(0, -1), m, at(0, 1))) * perCell;
  return Math.hypot(east, north) > MOST ? null : { east, north };
}

/** Arrows this close to each other are the same movement, m/s. */
const SAME = 8;

const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;

/**
 * A radar's motion checked against its neighbours': the middle of its own (counted twice) and theirs. One that mistook a
 * storm for another gets theirs, and so does one with too little echo to tell. null: nobody knows, or most of them say
 * something else (storms that split, or two lines that go different ways). Then the storms stay where they were seen.
 */
export function agreed(own: Motion | null, near: Motion[]): Motion | null {
  const all = own ? [own, own, ...near] : near;
  if (!all.length) return null;
  const both = { east: middle(all.map((m) => m.east)), north: middle(all.map((m) => m.north)) };
  return all.filter((m) => Math.hypot(m.east - both.east, m.north - both.north) <= SAME).length * 2 > all.length ? both : null;
}
