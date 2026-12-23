// Made by `npm run stormy` from nowcast.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Nowcast {
  /**
   * The best shift of `prev` for the block of `next` at (x0, y0), in pixels
   * across and down. Missing when the block is flat or fits everywhere.
   * @returns NaN when missing; NaN when missing
   */
  match(next: Grid<Float32Array>, prev: Grid<Float32Array>, x0: number, y0: number, bw: number, bh: number, search: number): [number, number];
}

export const nowcast = /* @__PURE__ */ program<Nowcast>({
  name: "nowcast",
  shapes: {"match":{"params":[{"name":"next","shape":"grid","num":"f32","out":false},{"name":"prev","shape":"grid","num":"f32","out":false},{"name":"x0","shape":"value","num":"i32","out":false},{"name":"y0","shape":"value","num":"i32","out":false},{"name":"bw","shape":"value","num":"i32","out":false},{"name":"bh","shape":"value","num":"i32","out":false},{"name":"search","shape":"value","num":"i32","out":false}],"returns":["f64","f64"]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function difference(next, next_rows, next_cols, prev, prev_rows, prev_cols, x0, y0, bw, bh, dx, dy) {
      let ya = 0, yb = 0, xa = 0, xb = 0, total$0p = 0, total$1p = 0, total$2p = 0, total$3p = 0, total$4p = 0, total$5p = 0, total$6p = 0, total$7p = 0, y = 0, x = 0, still = false, still$1 = false, once = false, once$1 = 0, once$2 = false, once$3 = 0, newer_at = 0, older_at = 0, still$2 = 0, v$ = 0;
      ya = Math.max(y0, dy);
      yb = Math.min((y0 + bh | 0), (next_rows + dy | 0));
      xa = Math.max(x0, dx);
      xb = Math.min((x0 + bw | 0), (next_cols + dx | 0));
      total$0p = 0; total$1p = 0; total$2p = 0; total$3p = 0; total$4p = 0; total$5p = 0; total$6p = 0; total$7p = 0;
      once$2 = (ya >= yb);
      if ((once$2 ? true : (xa >= xb))) {
        return [(((total$0p + total$4p) + (total$2p + total$6p)) + ((total$1p + total$5p) + (total$3p + total$7p))), 0];
      }
      once = (xa >= xb);
      still = (once || ((xa >= 0) && ((xb - 1) < next_cols)));
      once$1 = (-dx | 0);
      still$1 = (once || (((once$1 + xa) >= 0) && (((once$1 + xb) - 1) < prev_cols)));
      if (!(once$2 || ((ya >= 0) && ((yb - 1) < next_rows)))) throw $stop("place", 21);
      once$3 = (-dy | 0);
      if (!(once$2 || (((once$3 + ya) >= 0) && (((once$3 + yb) - 1) < prev_rows)))) throw $stop("place", 22);
      if (!(once$2 || still)) throw $stop("place", 23);
      if (!(once$2 || still$1)) throw $stop("place", 23);
      for (y = ya; y < yb; y += 1) {
        newer_at = Math.imul(y, next_cols);
        older_at = Math.imul((y - dy | 0), prev_cols);
        still$2 = (older_at - dx | 0);
        x = xa;
        for (; xb - x >= 8; x += 8) {
          total$0p += Math.abs((next[(newer_at + x | 0)] - prev[(x + still$2 | 0)]));
          total$1p += Math.abs((next[(newer_at + (x + 1 | 0) | 0)] - prev[((x + 1 | 0) + still$2 | 0)]));
          total$2p += Math.abs((next[(newer_at + (x + 2 | 0) | 0)] - prev[((x + 2 | 0) + still$2 | 0)]));
          total$3p += Math.abs((next[(newer_at + (x + 3 | 0) | 0)] - prev[((x + 3 | 0) + still$2 | 0)]));
          total$4p += Math.abs((next[(newer_at + (x + 4 | 0) | 0)] - prev[((x + 4 | 0) + still$2 | 0)]));
          total$5p += Math.abs((next[(newer_at + (x + 5 | 0) | 0)] - prev[((x + 5 | 0) + still$2 | 0)]));
          total$6p += Math.abs((next[(newer_at + (x + 6 | 0) | 0)] - prev[((x + 6 | 0) + still$2 | 0)]));
          total$7p += Math.abs((next[(newer_at + (x + 7 | 0) | 0)] - prev[((x + 7 | 0) + still$2 | 0)]));
        }
        for (; x < xb; x++) {
          v$ = Math.abs((next[(newer_at + x | 0)] - prev[(x + still$2 | 0)]));
          switch (x - xa & 7) {
            case 0: total$0p += v$; break;
            case 1: total$1p += v$; break;
            case 2: total$2p += v$; break;
            case 3: total$3p += v$; break;
            case 4: total$4p += v$; break;
            case 5: total$5p += v$; break;
            case 6: total$6p += v$; break;
            case 7: total$7p += v$; break;
          }
        }
      }
      return [(((total$0p + total$4p) + (total$2p + total$6p)) + ((total$1p + total$5p) + (total$3p + total$7p))), Math.imul((yb - ya | 0), (xb - xa | 0))];
    }
    function refine(l, c, r) {
      let den = 0;
      if ((l !== l)) {
        return 0;
      }
      if ((r !== r)) {
        return 0;
      }
      den = ((l - (2 * c)) + r);
      if ((den > 1e-9)) {
        return Math.max((-0.5), Math.min(0.5, ((l - r) / (2 * den))));
      }
      return 0;
    }
    function match(next, next_rows, next_cols, prev, prev_rows, prev_cols, x0, y0, bw, bh, search) {
      let side = 0, cost_size = 0, cost = null, best = 0, u = 0, v = 0, all = 0, count = 0, from = 0, to = 0, dy = 0, dx = 0, difference$1 = 0, difference$2 = 0, c = 0, i = 0, either = 0, left = 0, either$1 = 0, right = 0, either$2 = 0, up = 0, either$3 = 0, down = 0, refine$1 = 0, refine$2 = 0, c$1 = 0, den = 0, c$2 = 0, den$1 = 0, still = 0, still$1 = 0, still$2 = 0, once = false, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, still$4 = null, still$5 = null;
      side = (Math.imul(search, 2) + 1 | 0);
      cost_size = Math.imul(side, side);
      if (!(cost_size >= 0 && cost_size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 42);
      cost = new Float64Array(cost_size);
      cost.fill(NaN, 0, cost_size);
      best = Infinity;
      u = 0;
      v = 0;
      all = 0;
      count = 0;
      once = (search !== 2147483647);
      if (!once) throw $stop("size", 48);
      from = (-search | 0);
      to = (search + 1 | 0);
      still = (Math.imul(bw, bh) * 0.5);
      if (!((from >= to) || once)) throw $stop("size", 49);
      still$4 = next;
      still$5 = prev;
      for (dy = from; dy < to; dy += 1) {
        still$1 = (Math.imul((dy + search | 0), side) + search | 0);
        still$2 = Math.imul(dy, dy);
        for (dx = from; dx < to; dx += 1) {
          [difference$1, difference$2] = difference(still$4, next_rows, next_cols, still$5, prev_rows, prev_cols, x0, y0, bw, bh, dx, dy);
          once$1 = difference$2;
          if (!(once$1 < still)) {
            c = (difference$1 / once$1);
            once$2 = (dx + still$1 | 0);
            if (!(once$2 >>> 0 < cost_size)) throw $stop("place", 54);
            cost[once$2] = c;
            all = (all + c);
            count = (count + 1 | 0);
            if (((c < (best - 1e-9)) ? true : ((Math.abs((c - best)) <= 1e-9) ? ((Math.imul(dx, dx) + still$2 | 0) < (Math.imul(u, u) + Math.imul(v, v) | 0)) : false))) {
              best = c;
              u = dx;
              v = dy;
            }
          }
        }
      }
      if ((count === 0)) {
        return [NaN, NaN];
      }
      if ((best > (0.85 * (all / count)))) {
        return [NaN, NaN];
      }
      i = ((Math.imul((v + search | 0), side) + u | 0) + search | 0);
      if ((u > from)) {
        once$3 = (i + (-1) | 0);
        if (!(once$3 >>> 0 < cost_size)) throw $stop("place", 69);
        either = cost[once$3];
      } else {
        either = NaN;
      }
      left = either;
      if ((u < search)) {
        once$4 = (i + 1 | 0);
        if (!(once$4 >>> 0 < cost_size)) throw $stop("place", 70);
        either$1 = cost[once$4];
      } else {
        either$1 = NaN;
      }
      right = either$1;
      if ((v > from)) {
        once$5 = (i - side | 0);
        if (!(once$5 >>> 0 < cost_size)) throw $stop("place", 71);
        either$2 = cost[once$5];
      } else {
        either$2 = NaN;
      }
      up = either$2;
      if ((v < search)) {
        once$6 = (i + side | 0);
        if (!(once$6 >>> 0 < cost_size)) throw $stop("place", 72);
        either$3 = cost[once$6];
      } else {
        either$3 = NaN;
      }
      down = either$3;
      c$1 = best;
      if ((left !== left)) {
        refine$1 = 0;
      } else {
        if ((right !== right)) {
          refine$1 = 0;
        } else {
          den = ((left - (2 * c$1)) + right);
          if ((den > 1e-9)) {
            refine$1 = Math.max((-0.5), Math.min(0.5, ((left - right) / (2 * den))));
          } else {
            refine$1 = 0;
          }
        }
      }
      c$2 = best;
      if ((up !== up)) {
        refine$2 = 0;
      } else {
        if ((down !== down)) {
          refine$2 = 0;
        } else {
          den$1 = ((up - (2 * c$2)) + down);
          if ((den$1 > 1e-9)) {
            refine$2 = Math.max((-0.5), Math.min(0.5, ((up - down) / (2 * den$1))));
          } else {
            refine$2 = 0;
          }
        }
      }
      return [(u + refine$1), (v + refine$2)];
    }
    return { $reset: reset$, match: match };
  },
});
