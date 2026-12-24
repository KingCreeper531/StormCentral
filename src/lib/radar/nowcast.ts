/**
 * Future radar by extrapolation (a "nowcast"): how the echoes moved between
 * two recent scans, carried an hour forward. The same method radar nowcasts
 * are built on (pySTEPS' extrapolation, TITAN-style field tracking):
 *  1. each scan's colours become an echo-intensity grid;
 *  2. block matching: for each block of the newer scan, the shift of the older
 *     scan that fits it best (least mean absolute difference, refined to a
 *     fraction of a pixel by a parabola through the minimum) is its motion;
 *  3. the vectors are cleaned: a 3×3 median drops outliers, blocks without
 *     echoes borrow from their neighbours, and a field that disagrees with
 *     itself (or has too few blocks) falls back to the mean motion;
 *  4. semi-Lagrangian advection: each future pixel traces back along the
 *     motion field to where its echo was in the newest scan.
 * Echoes keep their strength and shape: no growth, decay or new storms.
 *
 * Plain functions on plain arrays, so it's tested in Node. The worker
 * (nowcast.worker.ts) fetches and draws the scans, use-nowcast.ts shows them.
 * What the page needs for that is in nowcast-view.ts: this file brings its
 * Stormy programs along, so only the worker loads it.
 */
import { frames } from "../stormy/kernels/frames";
import { nowcast, type Nowcast } from "../stormy/kernels/nowcast";
import type { Grid as Pixels } from "../stormy/runtime";
import { NOWCAST_STEP_MIN } from "./nowcast-view";

// ── Echo intensity ──────────────────────────────────────────────────────────

/**
 * Echo strength from radar colours, roughly along the reflectivity scale:
 * blue 1 → green 2 → yellow 3 → red 4 → magenta or white 5, scaled by
 * opacity; 0 where there's no echo. Any of the radar palettes in use (IEM,
 * NOAA) runs from cool to warm colours, which is all block matching needs.
 */
export function echoIntensity(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = rgba[p + 3]!;
    if (a < 32) continue;
    const r = rgba[p]! / 255;
    const g = rgba[p + 1]! / 255;
    const b = rgba[p + 2]! / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let rank: number;
    if (d < 0.15) rank = max > 0.8 ? 5 : 1;
    else {
      let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
      rank = hue >= 300 ? 5 : hue >= 150 ? 1 + (240 - Math.min(240, hue)) / 90 : hue >= 60 ? 2 + (150 - hue) / 90 : 3 + (60 - hue) / 60;
    }
    out[i] = (a / 255) * rank;
  }
  return out;
}

/** Fraction of the grid with any echo. */
export function echoCover(intensity: Float32Array): number {
  let n = 0;
  for (let i = 0; i < intensity.length; i++) if (intensity[i]! > 0) n++;
  return intensity.length ? n / intensity.length : 0;
}

/** Ground covered by echoes, km², what lies within `NEAR_KM` of the middle counted twice. */
export function rainArea(intensity: Float32Array, w: number, h: number, pixelKm: number): number {
  const near = (NEAR_KM / pixelKm) ** 2;
  let n = 0;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) if (intensity[i]! > 0) n += (x + 0.5 - w / 2) ** 2 + (y + 0.5 - h / 2) ** 2 <= near ? 2 : 1;
  return n * pixelKm ** 2;
}

/** Box-average by `f` (w×h → ⌊w/f⌋×⌊h/f⌋). */
export function downsample(src: Float32Array, w: number, h: number, f: number): { data: Float32Array; w: number; h: number } {
  if (f <= 1) return { data: src, w, h };
  const dw = Math.max(1, Math.floor(w / f));
  const dh = Math.max(1, Math.floor(h / f));
  const out = new Float32Array(dw * dh);
  const k = 1 / (f * f);
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      let s = 0;
      for (let yy = 0; yy < f; yy++) for (let xx = 0; xx < f; xx++) s += src[(y * f + yy) * w + x * f + xx]!;
      out[y * dw + x] = s * k;
    }
  return { data: out, w: dw, h: dh };
}

// ── Motion ──────────────────────────────────────────────────────────────────

/**
 * A motion field on a grid of square blocks, in pixels of the full grid per
 * the time between the two scans. Block (bx, by) is centred at
 * (ox + (bx + ½)·block, oy + (by + ½)·block).
 */
export interface Motion {
  cols: number;
  rows: number;
  block: number;
  ox: number;
  oy: number;
  u: Float32Array;
  v: Float32Array;
  /** 1 where the block had echoes and a clear best match. */
  valid: Uint8Array;
}

/**
 * The least rain to go by, in km² of echoes on the map, those near its middle
 * counted twice (`rainArea`). On 151 moments with little rain around Hawaii,
 * Puerto Rico and Guam the estimate led a radar that stands still from 100 km²
 * up, at every lead time; below that four maps had any motion to go by, and on two of them the
 * echoes seemed to race at over 90 km/h. It was 0.2% of the map: up to 3,000
 * km² on a computer, more than all of an evening's showers.
 */
export const MIN_RAIN_KM2 = 100;
/** How near the middle of the map, where the shown place usually is, rain counts twice. */
const NEAR_KM = 100;

export interface MatchOptions {
  /** Block edge in px. */
  block?: number;
  /** Largest shift tried, in px each way. */
  search?: number;
  /** Least share of a block with echoes for it to get a vector. */
  minCover?: number;
  /** Ground distance across a pixel of the full grid, km. */
  pixelKm?: number;
}

/** Best shift of `prev` for the region of `next` at (x0, y0, bw, bh); null when it's flat or ambiguous. Written in Stormy (stormy/kernels/nowcast.stormy). */
function matchRegion(stormy: Nowcast, prev: Pixels<Float32Array>, next: Pixels<Float32Array>, x0: number, y0: number, bw: number, bh: number, search: number) {
  const [u, v] = stormy.match(next, prev, x0, y0, bw, bh, search);
  return Number.isNaN(u) ? null : { u, v };
}

/** Block-matching motion from `prev` to `next` (echo intensities, both w×h): next(x) ≈ prev(x − motion). */
export function estimateMotion(prev: Float32Array, next: Float32Array, w: number, h: number, { block = 24, search = 14, minCover = 0.1 }: MatchOptions = {}): Motion {
  return nowcast.run((stormy) => {
    const cols = Math.max(1, Math.floor(w / block));
    const rows = Math.max(1, Math.floor(h / block));
    const bw = Math.min(block, w);
    const bh = Math.min(block, h);
    const m: Motion = {
      cols,
      rows,
      block,
      ox: Math.floor((w - cols * bw) / 2),
      oy: Math.floor((h - rows * bh) / 2),
      u: new Float32Array(cols * rows),
      v: new Float32Array(cols * rows),
      valid: new Uint8Array(cols * rows),
    };
    const [older, newer] = [prev, next].map((data) => ({ data: stormy.hold(data), rows: h, cols: w })) as [Pixels<Float32Array>, Pixels<Float32Array>];
    for (let by = 0; by < rows; by++)
      for (let bx = 0; bx < cols; bx++) {
        const x0 = m.ox + bx * bw;
        const y0 = m.oy + by * bh;
        let echoes = 0;
        for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) if (next[y * w + x]! > 0) echoes++;
        if (echoes < minCover * bw * bh) continue;
        const hit = matchRegion(stormy, older, newer, x0, y0, bw, bh, search);
        if (!hit) continue;
        const i = by * cols + bx;
        m.u[i] = hit.u;
        m.v[i] = hit.v;
        m.valid[i] = 1;
      }
    return m;
  });
}

/** One motion for the whole grid: the fallback when too few blocks have echoes of their own. */
export function globalMotion(prev: Float32Array, next: Float32Array, w: number, h: number, search = 14): { u: number; v: number } | null {
  return nowcast.run((stormy) => matchRegion(stormy, { data: prev, rows: h, cols: w }, { data: next, rows: h, cols: w }, 0, 0, w, h, search));
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2;
};

export const validCount = (m: Motion) => m.valid.reduce((n, x) => n + x, 0);

export function meanMotion(m: Motion): { u: number; v: number } {
  let u = 0;
  let v = 0;
  let n = 0;
  for (let i = 0; i < m.valid.length; i++)
    if (m.valid[i]) {
      u += m.u[i]!;
      v += m.v[i]!;
      n++;
    }
  return n ? { u: u / n, v: v / n } : { u: 0, v: 0 };
}

/** The same field with every block moving `u, v`. */
export function uniformMotion(m: Pick<Motion, "cols" | "rows" | "block" | "ox" | "oy">, u: number, v: number): Motion {
  const n = m.cols * m.rows;
  return { cols: m.cols, rows: m.rows, block: m.block, ox: m.ox, oy: m.oy, u: new Float32Array(n).fill(u), v: new Float32Array(n).fill(v), valid: new Uint8Array(n).fill(1) };
}

/**
 * Outliers out, gaps filled: each valid block takes the median of the valid
 * blocks around it (3×3); blocks without a vector take the inverse-distance
 * weighted mean of the valid ones.
 */
export function cleanMotion(m: Motion): Motion {
  const { cols, rows } = m;
  const u = new Float32Array(m.u);
  const v = new Float32Array(m.v);
  const valid = m.valid;
  for (let by = 0; by < rows; by++)
    for (let bx = 0; bx < cols; bx++) {
      const i = by * cols + bx;
      if (!valid[i]) continue;
      const us: number[] = [];
      const vs: number[] = [];
      for (let y = Math.max(0, by - 1); y <= Math.min(rows - 1, by + 1); y++)
        for (let x = Math.max(0, bx - 1); x <= Math.min(cols - 1, bx + 1); x++)
          if (valid[y * cols + x]) {
            us.push(m.u[y * cols + x]!);
            vs.push(m.v[y * cols + x]!);
          }
      if (us.length >= 3) {
        u[i] = median(us);
        v[i] = median(vs);
      }
    }
  return fill({ ...m, u, v, valid: new Uint8Array(valid) });
}

/** Blocks without a motion take the mean of the others', the nearest most (`sharp`: nearly alone, however many there are further off); in place. */
function fill(m: Motion, known: readonly number[] = Array.from(m.valid.keys()).filter((i) => m.valid[i]), sharp = false): Motion {
  const { cols, u, v, valid } = m;
  if (known.length)
    for (let i = 0; i < valid.length; i++) {
      if (valid[i]) continue;
      const bx = i % cols;
      const by = Math.floor(i / cols);
      let su = 0;
      let sv = 0;
      let sw = 0;
      for (const k of known) {
        const dx = (k % cols) - bx;
        const dy = Math.floor(k / cols) - by;
        const wgt = 1 / (sharp ? (dx * dx + dy * dy) ** 2 : dx * dx + dy * dy);
        su += wgt * u[k]!;
        sv += wgt * v[k]!;
        sw += wgt;
      }
      u[i] = su / sw;
      v[i] = sv / sw;
    }
  return m;
}

/**
 * Whether a cleaned field can be trusted block by block: enough blocks, and
 * they roughly agree. Otherwise the mean motion is the better guess.
 */
export function fieldIsReliable(m: Motion): boolean {
  const n = validCount(m);
  if (n < 3) return false;
  const mean = meanMotion(m);
  let dev = 0;
  for (let i = 0; i < m.valid.length; i++) if (m.valid[i]) dev += (m.u[i]! - mean.u) ** 2 + (m.v[i]! - mean.v) ** 2;
  return Math.sqrt(dev / n) <= Math.max(3, 1.5 * Math.hypot(mean.u, mean.v));
}

/**
 * The motion between two scans' echo intensities (w×h), ready to advect:
 * matched on a grid coarsened by `factor` (fast, and large enough shifts fit
 * the search window), cleaned, and the mean motion when the field isn't
 * reliable. Null when there's too little echo to tell.
 */
export function motionField(prev: Float32Array, next: Float32Array, w: number, h: number, factor = 1, opts: MatchOptions = {}): Motion | null {
  const { pixelKm = 1 } = opts;
  if (Math.min(rainArea(next, w, h, pixelKm), rainArea(prev, w, h, pixelKm)) < MIN_RAIN_KM2) return null;
  const a = downsample(prev, w, h, factor);
  const b = downsample(next, w, h, factor);
  const raw = estimateMotion(a.data, b.data, a.w, a.h, opts);
  let m: Motion;
  if (validCount(raw) >= 3) {
    const clean = cleanMotion(raw);
    m = fieldIsReliable(clean) ? clean : uniformMotion(clean, meanMotion(clean).u, meanMotion(clean).v);
  } else {
    const g = globalMotion(a.data, b.data, a.w, a.h, opts.search ?? 14);
    if (!g) return null;
    m = uniformMotion(raw, g.u, g.v);
  }
  // Back to full-grid pixels.
  const scale = (arr: Float32Array) => arr.map((x) => x * factor);
  return { ...m, block: m.block * factor, ox: m.ox * factor, oy: m.oy * factor, u: scale(m.u), v: scale(m.v) };
}

/** The part of a w-wide picture from (x0, y0) on, cw × ch big. */
function crop(src: Float32Array, w: number, x0: number, y0: number, cw: number, ch: number): Float32Array {
  const out = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) out.set(src.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + cw), y * cw);
  return out;
}

/** The motion at a place of the grid, between the middles of the blocks around it (frames.stormy does the same). */
export function motionAt(m: Motion, x: number, y: number): [number, number] {
  const gx = Math.max(0, Math.min(m.cols - 1, (x - m.ox) / m.block - 0.5));
  const gy = Math.max(0, Math.min(m.rows - 1, (y - m.oy) / m.block - 0.5));
  const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
  const [x1, y1] = [Math.min(m.cols - 1, x0 + 1), Math.min(m.rows - 1, y0 + 1)];
  const [fx, fy] = [gx - x0, gy - y0];
  const mix = (a: Float32Array) => (a[y0 * m.cols + x0]! * (1 - fx) + a[y0 * m.cols + x1]! * fx) * (1 - fy) + (a[y1 * m.cols + x0]! * (1 - fx) + a[y1 * m.cols + x1]! * fx) * fy;
  return [mix(m.u), mix(m.v)];
}

/** A part of a grid, in its pixels. */
export interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The blocks that are told apart around the map, in pixels of the wide picture. */
const LOCAL_BLOCK = 24;
/** The map's own motion has to explain the last quarter of an hour this much better than the one around it. */
const BETTER = 0.95;

/**
 * The motion between two scans of a wide area with the map (`own`) in its middle. A squall line far off would carry a
 * small storm near the place along with it: it has more echoes, and they outvote it. So the map's motion is measured
 * on its own as well, and each block with echoes takes the one that turns the older scan into the newer one better.
 * The rest goes by the blocks with echoes, the nearest most. Neighbours are evened out: where one block took this
 * motion and the next the other, rain would be drawn out into streaks between them.
 */
export function motionAround(prev: Float32Array, next: Float32Array, w: number, h: number, own: Part, factor = 1, opts: MatchOptions = {}): Motion | null {
  const wide = motionField(prev, next, w, h, factor, opts);
  const x0 = Math.max(0, Math.round(own.x));
  const y0 = Math.max(0, Math.round(own.y));
  const cw = Math.min(w, Math.round(own.x + own.w)) - x0;
  const ch = Math.min(h, Math.round(own.y + own.h)) - y0;
  const near = motionField(crop(prev, w, x0, y0, cw, ch), crop(next, w, x0, y0, cw, ch), cw, ch, factor, opts);
  if (!near || !wide) return wide ?? (near && { ...near, ox: near.ox + x0, oy: near.oy + y0 });
  const B = LOCAL_BLOCK;
  const cols = Math.max(1, Math.floor(w / B));
  const rows = Math.max(1, Math.floor(h / B));
  const m: Motion = { cols, rows, block: B, ox: Math.floor((w - cols * B) / 2), oy: Math.floor((h - rows * B) / 2), u: new Float32Array(cols * rows), v: new Float32Array(cols * rows), valid: new Uint8Array(cols * rows) };
  /** How far the older scan, moved on, is from the newer one around a block. */
  const off = (cx: number, cy: number, [u, v]: readonly [number, number]) => {
    let sum = 0;
    let n = 0;
    for (let y = Math.max(0, cy - B); y < Math.min(h, cy + B); y += 2)
      for (let x = Math.max(0, cx - B); x < Math.min(w, cx + B); x += 2) {
        const [px, py] = [Math.round(x - u), Math.round(y - v)];
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const [is, was] = [next[y * w + x]!, prev[py * w + px]!];
        if (!is && !was) continue;
        sum += Math.abs(is - was);
        n++;
      }
    return n ? sum / n : Infinity;
  };
  const wet: number[] = [];
  for (let by = 0; by < rows; by++)
    for (let bx = 0; bx < cols; bx++) {
      const [left, top] = [m.ox + bx * B, m.oy + by * B];
      let echoes = 0;
      for (let y = top; y < top + B; y++) for (let x = left; x < left + B; x++) if (next[y * w + x]! > 0) echoes++;
      if (echoes < MIN_ECHOES) continue;
      const [cx, cy] = [left + B / 2, top + B / 2];
      let best = motionAt(wide, cx, cy);
      if (cx >= x0 && cx < x0 + cw && cy >= y0 && cy < y0 + ch) {
        const mine = motionAt(near, cx - x0, cy - y0);
        if (off(cx, cy, mine) < BETTER * off(cx, cy, best)) best = mine;
      }
      const i = by * cols + bx;
      [m.u[i], m.v[i]] = best;
      m.valid[i] = 1;
      wet.push(i);
    }
  if (!wet.length) return wide;
  return soften(fill(m, wet, true));
}
/** Each block with its neighbours, itself counted four times, those beside it twice and those at its corners once. */
function soften(m: Motion): Motion {
  const { cols, rows } = m;
  const even = (a: Float32Array) =>
    a.map((_, i) => {
      const [x, y] = [i % cols, Math.floor(i / cols)];
      let sum = 0;
      let all = 0;
      for (let by = Math.max(0, y - 1); by <= Math.min(rows - 1, y + 1); by++)
        for (let bx = Math.max(0, x - 1); bx <= Math.min(cols - 1, x + 1); bx++) {
          const share = (bx === x ? 2 : 1) * (by === y ? 2 : 1);
          sum += share * a[by * cols + bx]!;
          all += share;
        }
      return sum / all;
    });
  return { ...m, u: even(m.u), v: even(m.v) };
}
/** A block with fewer pixels of echo than this goes by its neighbours. */
const MIN_ECHOES = 12;

/** A motion measured on another grid of the same map, in pixels of this one: `from`'s top left corner lies at (`left`, `top`) and its pixels are `px` × `py` big. */
export function motionOn(m: Motion, { left, top, px, py }: Pick<Around, "left" | "top" | "px" | "py">): Motion {
  return { ...m, block: m.block * px, ox: left + m.ox * px, oy: top + m.oy * py, u: m.u.map((x) => x * px), v: m.v.map((x) => x * py) };
}

/** A picture's first `n` pixels as one number each, red in the lowest byte: for Stormy, without a copy when it can. */
function colors(rgba: ArrayLike<number>, n: number): Uint32Array {
  const bytes = rgba instanceof Uint8ClampedArray && rgba.byteOffset % 4 === 0 && rgba.length >= n * 4 ? rgba : new Uint8ClampedArray(n * 4);
  if (bytes !== rgba) for (let i = Math.min(n * 4, rgba.length) - 1; i >= 0; i--) bytes[i] = rgba[i]!;
  return new Uint32Array(bytes.buffer, bytes.byteOffset, n);
}

/** What a pixel says whose echo would come from where nothing was loaded, or where no radar looks (`hatch` draws it). No radar's colour is this faint. */
export const UNKNOWN = 0x01ffffff;

/** A coarser picture of a wider area around the one that moves: what's in it within the hour comes from there. */
export interface Around {
  rgba: ArrayLike<number>;
  w: number;
  h: number;
  /** Its top left corner and the size of its pixels, both in pixels of the picture it's around. */
  left: number;
  top: number;
  px: number;
  py: number;
}

export interface AdvectOptions {
  /** How much of the motion the scan is behind already, for one older than the time the steps count from. */
  before?: number;
  around?: Around | null;
  /** What a pixel gets that comes from outside of it all: `UNKNOWN`, or 0 for nothing. */
  outside?: number;
}

/**
 * The newest scan one step ahead, two steps ahead, and so on up to `steps`:
 * each pixel traces back along the field (`perStep` of the motion per step)
 * to where its echo was, and keeps its color (nearest pixel, so palette
 * colors stay exact). Each frame goes on from where the pixels were in the
 * one before. Past the edge of the picture the echo is read from `around`,
 * and what comes from beyond that is `outside`, never simply dry. Frame `s`
 * has its opacity scaled by `fade(s)`. The drawing is in Stormy
 * (`stormy/kernels/frames.stormy`).
 */
export function* advectFrames(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
  m: Motion,
  steps: number,
  perStep: number,
  fade: (step: number) => number = () => 1,
  { before = 0, around = null, outside = 0 }: AdvectOptions = {},
): Generator<Uint8ClampedArray<ArrayBuffer>> {
  const n = w * h;
  const from = { data: colors(rgba, n), rows: h, cols: w };
  const wide = around ? { data: colors(around.rgba, around.w * around.h), rows: around.h, cols: around.w } : { data: new Uint32Array(0), rows: 0, cols: 0 };
  const { left, top, px, py } = around ?? { left: 0, top: 0, px: 1, py: 1 };
  const u = { data: m.u, rows: m.rows, cols: m.cols };
  const v = { data: m.v, rows: m.rows, cols: m.cols };
  // Where each pixel has come from so far.
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = (i % w) + 0.5;
    ys[i] = Math.floor(i / w) + 0.5;
  }
  for (let s = 1; s <= steps; s++) {
    const out = new Uint8ClampedArray(n * 4);
    // `xs` and `ys` only change when it works, so a second try starts from the same places.
    frames.run((stormy) =>
      stormy.frame(from, wide, left, top, 1 / px, 1 / py, xs, ys, u, v, m.block, m.ox, m.oy, s === 1 ? perStep + before : perStep, fade(s), outside, new Uint32Array(out.buffer)),
    );
    yield out;
  }
}

/** Gray stripes for a picture's `UNKNOWN` pixels, which stay where they are from one frame to the next. Returns the share of the map they cover, without its margin (`edge`, a part of each side). */
export function hatch(rgba: Uint8ClampedArray, w: number, h: number, edge = 0): number {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
  const [x0, y0] = [Math.floor(w * edge), Math.floor(h * edge)];
  let n = 0;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (px[i] !== UNKNOWN) continue;
      px[i] = (x + y) % 9 < 2 ? STRIPE : BETWEEN;
      if (x >= x0 && x < w - x0 && y >= y0 && y < h - y0) n++;
    }
  return n / Math.max(1, (w - 2 * x0) * (h - 2 * y0));
}
const STRIPE = 0xb09c9288;
const BETWEEN = 0x289c9288;

/** Opacity of the frame `leadMin` ahead: a little fainter the further out, as the guess gets rougher. */
export const leadFade = (leadMin: number) => 1 - 0.05 * (leadMin / NOWCAST_STEP_MIN);

/**
 * Paints `over` onto `under`, in place: where `over` has an echo it hides what's below. The two are radars that share
 * no place, so this only decides about storms that crossed from one picture into the other since.
 */
export function layOver(under: Uint8ClampedArray, over: Uint8ClampedArray) {
  const a = new Uint32Array(under.buffer, under.byteOffset, under.length >> 2);
  const b = new Uint32Array(over.buffer, over.byteOffset, over.length >> 2);
  for (let i = 0; i < a.length; i++) if (b[i]! >>> 24) a[i] = b[i]!;
}
