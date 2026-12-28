/**
 * Takes out of a picture made of many radars what isn't weather. Europe's comes with the highest echo any radar has over
 * each square kilometer, so one radar's speck of ground, ship or wind farm stays in it, and so do the thin rays of other
 * transmitters. Three rules, in this order:
 *  - fainter than FAINT_DBZ is nothing: rings of noise around the antennas, and little that reaches the ground;
 *  - an echo that nowhere fills a square of CORE_KM km is a scatter of dots or a thin ray, and one that is long and
 *    straight as a ruler (RAY_KM long, RAY_WIDE km to either side of its line) is a wider ray;
 *  - an echo smaller than MIN_KM2 is a speck, the limit the words about the radar have too (MIN_ECHO_KM2 in reading.ts).
 *
 * What goes turns to CLEAR, but to UNSEEN where no radar looks well: FAR_KM from the nearest one the beam is some 4 km up,
 * and a speck there can be the top of a shower. What's dry there turns to FAR_CLEAR.
 *
 * It works in steps (a generator): whoever runs it can let others have their turn in between.
 */
import { CLEAR, FAR_CLEAR, levelOf, UNSEEN } from "./levels";

export const FAINT_DBZ = 5;
export const MIN_KM2 = 12;
export const CORE_KM = 3;
export const RAY_KM = 20;
export const RAY_WIDE = 1.1;
/** From here on a radar can miss rain and snow, as in areas.ts. Here they see 240 to 250 km far. */
export const FAR_KM = 200;

const ROWS = 160;

/** Cleans `px` (levels, `w` wide) in place. `radars`: where those stand that it was made from, in its own columns and rows; null where nobody says. */
export function* cleaning(px: Uint8Array, w: number, radars: readonly (readonly [x: number, y: number])[] | null): Generator<void, void> {
  const h = px.length / w;
  const faint = levelOf(FAINT_DBZ);
  // A bit for each pixel: a byte would be 17 MB.
  const seen = new Uint8Array((px.length >> 3) + 1);
  const isSeen = (i: number) => (seen[i >> 3]! >> (i & 7)) & 1;
  const see = (i: number) => void (seen[i >> 3]! |= 1 << (i & 7));
  const far = radars ? farFrom(radars, w, h) : () => false;
  yield;
  const todo: number[] = [];
  let work = 0;
  const step = w * ROWS;
  for (let i = 0; i < px.length; i++) {
    if (i % step === 0) yield;
    const v = px[i]!;
    if (v <= CLEAR || isSeen(i)) continue;
    if (v < faint) {
      px[i] = far(i) ? UNSEEN : CLEAR;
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
    for (const j of todo) px[j] = far(j) ? UNSEEN : CLEAR;
  }
  for (let r = 0; radars && r * BLOCK < h; r++) {
    if (r % 16 === 0) yield;
    for (let c = 0; c * BLOCK < w; c++) {
      if (!far(r * BLOCK * w + c * BLOCK)) continue;
      for (let y = r * BLOCK; y < Math.min(h, (r + 1) * BLOCK); y++) for (let i = y * w + c * BLOCK; i < y * w + Math.min(w, (c + 1) * BLOCK); i++) if (px[i] === CLEAR) px[i] = FAR_CLEAR;
    }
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

const BLOCK = 10;
/** Whether a pixel is further than FAR_KM from each of these radars (columns and rows of the picture, in km), by blocks of 10 km. */
function farFrom(radars: readonly (readonly [x: number, y: number])[], w: number, h: number): (i: number) => boolean {
  const cols = Math.ceil(w / BLOCK);
  const far = new Uint8Array(cols * Math.ceil(h / BLOCK)).fill(1);
  const reach = Math.ceil(FAR_KM / BLOCK);
  for (const [x, y] of radars) {
    const [c0, r0] = [Math.floor(x / BLOCK), Math.floor(y / BLOCK)];
    for (let r = Math.max(0, r0 - reach); r <= r0 + reach && r * BLOCK < h; r++)
      for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) if (Math.hypot((c + 0.5) * BLOCK - x, (r + 0.5) * BLOCK - y) <= FAR_KM) far[r * cols + c] = 0;
  }
  return (i) => far[Math.floor(Math.floor(i / w) / BLOCK) * cols + Math.floor((i % w) / BLOCK)] === 1;
}
