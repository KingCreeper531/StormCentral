/**
 * Where the hour's estimate is in doubt. It moves a whole map by one smooth motion, and a storm that goes another way
 * is then missing from where it really gets to, which looks dry. So each piece of echo is also sent on by the motion
 * that explains its own last quarter of an hour best, and where one arrives that the estimate has nothing near, nobody
 * can say it stays dry.
 */
import { nowcast } from "../stormy/kernels/nowcast";
import { downsample, echoIntensity, motionAt, UNKNOWN, type Motion } from "./nowcast";

/** The scans are looked at with pixels about this big, km. */
const PIXEL_KM = 3;
/** Edge of a piece, and of the window its motion is looked for in, km. */
const PIECE_KM = 18;
const WINDOW_KM = 42;
/** A piece needs this much echo, km². */
const LEAST_KM2 = 20;
/** Its own motion has to fit this much better than the estimate's to be taken. */
const FITS_BETTER = 0.6;
/** Nothing faster is looked for, km/h. */
const FASTEST_KMH = 110;
/** As near as this to an echo of the estimate's it isn't missing, only a little off, km. */
const NEAR_KM = 5;
/** Echo from here on (`echoIntensity`) is rain on the ground: 20 dBZ. */
export const RAIN = 1.75;

interface Piece {
  /** Its pixels with rain. */
  px: number[];
  /** Pixels in the time between the two scans. */
  u: number;
  v: number;
}

/** Where a picture lies on the map's, in pixels of that one (`Around`). */
export interface Place {
  left: number;
  top: number;
  px: number;
  py: number;
}

/** The pieces of a scan, each with its own motion, on a grid of its own. */
export interface Pieces {
  all: Piece[];
  w: number;
  h: number;
  place: Place;
}

/**
 * The newer scan in pieces and how each of them moves. `picture` is what of it is shown, `field` the estimate's motion,
 * in pixels for the time between the scans. A piece's neighbours have to go its way as well, as far as there are any:
 * in wide areas of rain a single window often fits something else by chance.
 */
export function piecesOf(older: Float32Array, newer: Float32Array, picture: ArrayLike<number>, width: number, height: number, field: Motion, { pixelKm, gapMin, place }: { pixelKm: number; gapMin: number; place: Place }): Pieces {
  const f = Math.max(1, Math.round(PIXEL_KM / pixelKm));
  const { data: prev } = downsample(older, width, height, f);
  const { data: next, w, h } = downsample(newer, width, height, f);
  const shown = downsample(echoIntensity(picture, width, height), width, height, f).data;
  const km = pixelKm * f;
  const size = Math.max(2, Math.round(PIECE_KM / km));
  const half = Math.round(WINDOW_KM / km / 2);
  const search = Math.ceil(((FASTEST_KMH / 60) * gapMin) / km);
  const found = nowcast.run((stormy) => {
    const from = { data: stormy.hold(prev), rows: h, cols: w };
    const to = { data: stormy.hold(next), rows: h, cols: w };
    const out: (Piece & { cx: number; cy: number; usual: [number, number]; own: boolean })[] = [];
    for (let y0 = 0; y0 < h; y0 += size)
      for (let x0 = 0; x0 < w; x0 += size) {
        const px: number[] = [];
        let echoes = 0;
        for (let y = y0; y < Math.min(h, y0 + size); y++)
          for (let x = x0; x < Math.min(w, x0 + size); x++) {
            if (next[y * w + x]! > 0) echoes++;
            if (shown[y * w + x]! >= RAIN) px.push(y * w + x);
          }
        if (echoes * km ** 2 < LEAST_KM2) continue;
        const [cx, cy] = [x0 + size / 2, y0 + size / 2];
        const usual = motionAt(field, cx * f, cy * f).map((x) => x / f) as [number, number];
        const [l, t] = [Math.max(0, Math.round(cx - half)), Math.max(0, Math.round(cy - half))];
        const box = [l, t, Math.min(w, Math.round(cx + half)) - l, Math.min(h, Math.round(cy + half)) - t] as const;
        const [a, b] = stormy.match(to, from, ...box, search);
        const own = !Number.isNaN(a) && misfit(prev, next, w, h, box, a, b) < FITS_BETTER * misfit(prev, next, w, h, box, ...usual);
        out.push({ px, u: own ? a : usual[0], v: own ? b : usual[1], cx, cy, usual, own });
      }
    return out;
  });
  const all = found.map((p) => {
    const beside = p.own ? found.filter((o) => o !== p && Math.hypot(o.cx - p.cx, o.cy - p.cy) < size * 1.5) : [];
    const same = beside.filter((o) => Math.hypot(o.u - p.u, o.v - p.v) < 0.4 * Math.hypot(p.u - p.usual[0], p.v - p.usual[1]));
    return same.length * 2 >= beside.length ? { px: p.px, u: p.u, v: p.v } : { px: p.px, u: p.usual[0], v: p.usual[1] };
  });
  return { all, w, h, place: { left: place.left, top: place.top, px: place.px * f, py: place.py * f } };
}

/** How far the older scan, moved on, is from the newer one in a window: the mean difference where either has an echo. */
function misfit(prev: Float32Array, next: Float32Array, w: number, h: number, [l, t, bw, bh]: readonly [number, number, number, number], u: number, v: number): number {
  let sum = 0;
  let n = 0;
  for (let y = t; y < t + bh; y++)
    for (let x = l; x < l + bw; x++) {
      const [px, py] = [Math.round(x - u), Math.round(y - v)];
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const [is, was] = [next[y * w + x]!, prev[py * w + px]!];
      if (!is && !was) continue;
      sum += Math.abs(is - was);
      n++;
    }
  return n ? sum / n : Infinity;
}

/** Every pixel within `r` of a marked one, along and across. */
function widened(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (src: Uint8Array, count: number, step: number, lines: number, line: number) => {
    const out = new Uint8Array(src.length);
    for (let l = 0; l < lines; l++) {
      let done = -1;
      for (let i = 0; i < count; i++) {
        if (!src[l * line + i * step]) continue;
        const end = Math.min(count - 1, i + r);
        for (let k = Math.max(0, i - r, done + 1); k <= end; k++) out[l * line + k * step] = 1;
        done = Math.max(done, end);
      }
    }
    return out;
  };
  return pass(pass(mask, w, 1, h, w), h, w, w, 1);
}

/**
 * Marks the dry places of a frame that a piece going its own way gets to, `part` times the time between the scans
 * after the newer one. `w` × `h` is the frame's size, `pixelKm` its pixels'.
 */
export function markDoubt(rgba: Uint8ClampedArray, w: number, h: number, pixelKm: number, { all, w: cols, h: rows, place }: Pieces, part: number) {
  const there = new Uint8Array(cols * rows);
  for (const { px, u, v } of all) {
    const [dx, dy] = [Math.round(u * part), Math.round(v * part)];
    for (const i of px) {
      const [x, y] = [(i % cols) + dx, Math.floor(i / cols) + dy];
      if (x >= 0 && y >= 0 && x < cols && y < rows) there[y * cols + x] = 1;
    }
  }
  // At the frame's edge an echo as near as that may lie outside of it. The edge is past the map's.
  const edge = Math.round(NEAR_KM / pixelKm);
  const out = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
  const near = widened(
    Uint8Array.from(out, (p) => +(p !== UNKNOWN && p >>> 24 > 0)),
    w,
    h,
    edge,
  );
  for (let y = edge; y < h - edge; y++) {
    const r = Math.floor((y + 0.5 - place.top) / place.py);
    for (let x = edge; x < w - edge; x++) {
      const i = y * w + x;
      if (near[i] || r < 0 || r >= rows) continue;
      const c = Math.floor((x + 0.5 - place.left) / place.px);
      if (c >= 0 && c < cols && there[r * cols + c]) out[i] = UNKNOWN;
    }
  }
}
