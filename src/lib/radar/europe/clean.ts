/**
 * Takes out of Europe's picture what isn't weather. It comes with the highest echo any radar has over each square
 * kilometer, so one radar's speck of ground, ship or wind farm stays in it, and so do the thin rays of other
 * transmitters. Three rules, in this order:
 *  - fainter than FAINT_DBZ is nothing: rings of noise around the antennas, and little that reaches the ground;
 *  - an echo that nowhere fills a square of CORE_KM km is a scatter of dots or a thin ray, and one that is long and
 *    straight as a ruler (RAY_KM long, RAY_WIDE km to either side of its line) is a wider ray;
 *  - an echo smaller than MIN_KM2 is a speck, the limit the words about the radar have too (MIN_ECHO_KM2 in reading.ts).
 *
 * What goes turns to CLEAR, but to UNSEEN where no radar looks well: within EDGE_KM of the end of all radars' sight the
 * beam is some 4 km up, and a speck there can be the top of a shower.
 *
 * It works in steps (a generator): whoever runs it can let others have their turn in between.
 */
import { CLEAR, levelOf, UNSEEN } from "./grid";

export const FAINT_DBZ = 5;
export const MIN_KM2 = 12;
export const CORE_KM = 3;
export const RAY_KM = 20;
export const RAY_WIDE = 1.1;
/** A radar sees 240 to 250 km far here; from 200 km on (FAR_KM in areas.ts) it can miss rain and snow. */
export const EDGE_KM = 50;

const ROWS = 160;

/** Cleans `px` (levels, `w` wide) in place. */
export function* cleaning(px: Uint8Array, w: number): Generator<void, void> {
  const h = px.length / w;
  const faint = levelOf(FAINT_DBZ);
  // A bit for each pixel: a byte would be 17 MB.
  const seen = new Uint8Array((px.length >> 3) + 1);
  const isSeen = (i: number) => (seen[i >> 3]! >> (i & 7)) & 1;
  const see = (i: number) => void (seen[i >> 3]! |= 1 << (i & 7));
  const edge = edgeOf(px, w);
  yield;
  const todo: number[] = [];
  let work = 0;
  const step = w * ROWS;
  for (let i = 0; i < px.length; i++) {
    if (i % step === 0) yield;
    const v = px[i]!;
    if (v <= CLEAR || isSeen(i)) continue;
    if (v < faint) {
      px[i] = edge(i) ? UNSEEN : CLEAR;
      continue;
    }
    see(i);
    todo.length = 0;
    todo.push(i);
    let core = false;
    for (let k = 0; k < todo.length; k++) {
      const at = todo[k]!;
      const x = at % w;
      const y = (at - x) / w;
      let around = 0;
      for (let yy = y > 0 ? y - 1 : 0; yy <= y + 1 && yy < h; yy++)
        for (let xx = x > 0 ? x - 1 : 0; xx <= x + 1 && xx < w; xx++) {
          const j = yy * w + xx;
          if (px[j]! < faint) continue;
          around++;
          if (isSeen(j)) continue;
          see(j);
          todo.push(j);
        }
      if (around === CORE_KM * CORE_KM) core = true;
      if (++work % 100_000 === 0) yield;
    }
    if (core && todo.length >= MIN_KM2 && !isRay(todo, w)) continue;
    for (const j of todo) px[j] = edge(j) ? UNSEEN : CLEAR;
  }
}

/** Whether an echo is a straight line: how far its pixels spread along its longest direction, and across it. */
function isRay(pixels: readonly number[], w: number): boolean {
  const n = pixels.length;
  // A ray has at most some 4 km by the 250 km a radar sees.
  if (n < RAY_KM || n > 1000) return false;
  let [sx, sy, xx, yy, xy] = [0, 0, 0, 0, 0];
  const [x0, y0] = [pixels[0]! % w, Math.floor(pixels[0]! / w)];
  for (const i of pixels) {
    const x = (i % w) - x0;
    const y = Math.floor(i / w) - y0;
    sx += x;
    sy += y;
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  const [a, b, c] = [xx / n - (sx / n) ** 2, yy / n - (sy / n) ** 2, xy / n - (sx * sy) / n ** 2];
  const half = Math.hypot((a - b) / 2, c);
  const along = (a + b) / 2 + half;
  const across = (a + b) / 2 - half;
  // Evenly spread over a length L, the spread is L²/12.
  return along >= RAY_KM ** 2 / 12 && across <= RAY_WIDE ** 2;
}

/** Whether a pixel is within EDGE_KM of where no radar looks, by blocks of 10 km. */
function edgeOf(px: Uint8Array, w: number): (i: number) => boolean {
  const B = 10;
  const h = px.length / w;
  const cols = Math.ceil(w / B);
  const rows = Math.ceil(h / B);
  let near = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) near[r * cols + c] = px[Math.min(h - 1, r * B + B / 2) * w + Math.min(w - 1, c * B + B / 2)] === UNSEEN ? 1 : 0;
  // Widened one block at a time, so about round.
  for (let n = 0; n < EDGE_KM / B; n++) {
    const next = near.slice();
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (near[r * cols + c]) continue;
        const at = (rr: number, cc: number) => rr < 0 || cc < 0 || rr >= rows || cc >= cols || near[rr * cols + cc] === 1;
        if (at(r - 1, c) || at(r + 1, c) || at(r, c - 1) || at(r, c + 1) || (n % 2 === 1 && (at(r - 1, c - 1) || at(r - 1, c + 1) || at(r + 1, c - 1) || at(r + 1, c + 1)))) next[r * cols + c] = 1;
      }
    near = next;
  }
  return (i) => near[Math.floor(Math.floor(i / w) / B) * cols + Math.floor((i % w) / B)] === 1;
}
