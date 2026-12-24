// Made by `npm run stormy` from frames.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Frames {
  /**
   * Each place one step further back (a `part` of the motion between two scans),
   * and the picture from there. `around` is a wider picture whose top left corner
   * is at `around_left`, `around_top`, with `scale_x` and `scale_y` of its pixels
   * to one of `from`; an empty one if there's none.
   * @param xs written to, in px
   * @param ys written to, in px
   * @param u in px
   * @param v in px
   * @param block in px
   * @param left in px
   * @param top in px
   * @param to written to
   */
  frame(from: Grid<Uint32Array>, around: Grid<Uint32Array>, around_left: number, around_top: number, scale_x: number, scale_y: number, xs: Input<Float32Array>, ys: Input<Float32Array>, u: Grid<Float32Array>, v: Grid<Float32Array>, block: number, left: number, top: number, part: number, fade: number, unknown: number, to: Input<Uint32Array>): void;
}

export const frames = /* @__PURE__ */ program<Frames>({
  name: "frames",
  shapes: {"frame":{"params":[{"name":"from","shape":"grid","num":"u32","out":false},{"name":"around","shape":"grid","num":"u32","out":false},{"name":"around_left","shape":"value","num":"f64","out":false},{"name":"around_top","shape":"value","num":"f64","out":false},{"name":"scale_x","shape":"value","num":"f64","out":false},{"name":"scale_y","shape":"value","num":"f64","out":false},{"name":"xs","shape":"list","num":"f32","out":true},{"name":"ys","shape":"list","num":"f32","out":true},{"name":"u","shape":"grid","num":"f32","out":false},{"name":"v","shape":"grid","num":"f32","out":false},{"name":"block","shape":"value","num":"f64","out":false},{"name":"left","shape":"value","num":"f64","out":false},{"name":"top","shape":"value","num":"f64","out":false},{"name":"part","shape":"value","num":"f64","out":false},{"name":"fade","shape":"value","num":"f64","out":false},{"name":"unknown","shape":"value","num":"u32","out":false},{"name":"to","shape":"list","num":"u32","out":true}],"returns":[]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function find_blocks(xs, xs_length, ys, ys_length, cols, rows, block, left, top, bx, bx_length, by, by_length, x0, x0_length, y0, y0_length) {
      let i = 0, x = 0, y = 0, still = 0, still$1 = 0, once = false;
      still = (cols + (-1) | 0);
      still$1 = (rows + (-1) | 0);
      once = (0 >= xs_length);
      if (!(once || ((xs_length - 1) < ys_length))) throw $stop("place", 15);
      if (!(once || ((xs_length - 1) < bx_length))) throw $stop("place", 16);
      if (!(once || ((xs_length - 1) < by_length))) throw $stop("place", 17);
      if (!(once || ((xs_length - 1) < x0_length))) throw $stop("place", 18);
      if (!(once || ((xs_length - 1) < y0_length))) throw $stop("place", 19);
      for (i = 0; i < xs_length; i++) {
        x = Math.max(0, Math.min(still, (((xs[i] - left) / block) - 0.5)));
        y = Math.max(0, Math.min(still$1, (((ys[i] - top) / block) - 0.5)));
        bx[i] = x;
        by[i] = y;
        x0[i] = $i32(Math.floor(x));
        y0[i] = $i32(Math.floor(y));
      }
    }
    function trace(xs, xs_length, ys, ys_length, bx, bx_length, by, by_length, u, u_rows, u_cols, v, v_rows, v_cols, x0, y0, part) {
      let x1 = 0, y1 = 0, u00 = 0, u10 = 0, u01 = 0, u11 = 0, v00 = 0, v10 = 0, v01 = 0, v11 = 0, i = 0, fx = 0, fy = 0, w00 = 0, w10 = 0, w01 = 0, w11 = 0, still = 0, still$1 = 0, still$2 = 0, still$3 = 0, still$4 = 0, still$5 = 0, still$6 = 0, still$7 = 0, still$8 = 0, still$9 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = false, once$5 = 0, once$6 = 0;
      x1 = Math.min((u_cols + (-1) | 0), (x0 + 1 | 0));
      y1 = Math.min((u_rows + (-1) | 0), (y0 + 1 | 0));
      if (!(y0 >>> 0 < u_rows)) throw $stop("place", 27);
      if (!(x0 >>> 0 < u_cols)) throw $stop("place", 27);
      once = Math.imul(y0, u_cols);
      u00 = u[(once + x0 | 0)];
      if (!(x1 >>> 0 < u_cols)) throw $stop("place", 28);
      u10 = u[(once + x1 | 0)];
      if (!(y1 >>> 0 < u_rows)) throw $stop("place", 29);
      once$1 = Math.imul(y1, u_cols);
      u01 = u[(once$1 + x0 | 0)];
      u11 = u[(once$1 + x1 | 0)];
      if (!(y0 >>> 0 < v_rows)) throw $stop("place", 31);
      if (!(x0 >>> 0 < v_cols)) throw $stop("place", 31);
      once$2 = Math.imul(y0, v_cols);
      v00 = v[(once$2 + x0 | 0)];
      if (!(x1 >>> 0 < v_cols)) throw $stop("place", 32);
      v10 = v[(once$2 + x1 | 0)];
      if (!(y1 >>> 0 < v_rows)) throw $stop("place", 33);
      once$3 = Math.imul(y1, v_cols);
      v01 = v[(once$3 + x0 | 0)];
      v11 = v[(once$3 + x1 | 0)];
      still = x0;
      still$1 = y0;
      still$2 = u00;
      still$3 = u10;
      still$4 = u01;
      still$5 = u11;
      still$6 = v00;
      still$7 = v10;
      still$8 = v01;
      still$9 = v11;
      once$4 = (0 >= xs_length);
      if (!(once$4 || ((xs_length - 1) < bx_length))) throw $stop("place", 36);
      if (!(once$4 || ((xs_length - 1) < by_length))) throw $stop("place", 37);
      if (!(once$4 || ((xs_length - 1) < ys_length))) throw $stop("place", 43);
      for (i = 0; i < xs_length; i++) {
        fx = (bx[i] - still);
        fy = (by[i] - still$1);
        once$6 = (1 - fx);
        once$5 = (1 - fy);
        w00 = (once$6 * once$5);
        w10 = (fx * once$5);
        w01 = (once$6 * fy);
        w11 = (fx * fy);
        xs[i] = (xs[i] - (((((still$2 * w00) + (still$3 * w10)) + (still$4 * w01)) + (still$5 * w11)) * part));
        ys[i] = (ys[i] - (((((still$6 * w00) + (still$7 * w10)) + (still$8 * w01)) + (still$9 * w11)) * part));
      }
    }
    function trace_row(xs, xs_length, ys, ys_length, bx, bx_length, by, by_length, x0, x0_length, y0, y0_length, u, u_rows, u_cols, v, v_rows, v_cols, part) {
      let from = 0, x = 0, y = 0, end = 0, either = false, from$1 = 0, to = 0, from$2 = 0, to$1 = 0, from$3 = 0, to$2 = 0, from$4 = 0, to$3 = 0, still = null, still$1 = null;
      from = 0;
      still = u;
      still$1 = v;
      L0: for (;;) {
        if ((from >= xs_length)) {
          break L0;
        }
        if (!(from >>> 0 < x0_length)) throw $stop("place", 51);
        x = x0[from];
        if (!(from >>> 0 < y0_length)) throw $stop("place", 52);
        y = y0[from];
        end = (from + 1 | 0);
        L2: for (;;) {
          if ((end >= xs_length)) {
            break L2;
          }
          if (!(end >>> 0 < x0_length)) throw $stop("place", 55);
          if ((x0[end] !== x)) {
            either = true;
          } else {
            if (!(end >>> 0 < y0_length)) throw $stop("place", 55);
            either = (y0[end] !== y);
          }
          if (either) {
            break L2;
          }
          end = (end + 1 | 0);
        }
        from$1 = from;
        to = end;
        if (!((from$1 >>> 0) <= (to >>> 0))) throw $stop("place", 58);
        if (!((to >>> 0) <= (xs_length >>> 0))) throw $stop("place", 58);
        from$2 = from;
        to$1 = end;
        if (!((from$2 >>> 0) <= (to$1 >>> 0))) throw $stop("place", 58);
        if (!((to$1 >>> 0) <= (ys_length >>> 0))) throw $stop("place", 58);
        from$3 = from;
        to$2 = end;
        if (!((from$3 >>> 0) <= (to$2 >>> 0))) throw $stop("place", 58);
        if (!((to$2 >>> 0) <= (bx_length >>> 0))) throw $stop("place", 58);
        from$4 = from;
        to$3 = end;
        if (!((from$4 >>> 0) <= (to$3 >>> 0))) throw $stop("place", 58);
        if (!((to$3 >>> 0) <= (by_length >>> 0))) throw $stop("place", 58);
        trace(xs.subarray(from$1), (to - from$1 | 0), ys.subarray(from$2), (to$1 - from$2 | 0), bx.subarray(from$3), (to$2 - from$3 | 0), by.subarray(from$4), (to$3 - from$4 | 0), still, u_rows, u_cols, still$1, v_rows, v_cols, x, y, part);
        from = end;
      }
    }
    function paint_row(from, from_rows, from_cols, around, around_rows, around_cols, left, top, scale_x, scale_y, xs, xs_length, ys, ys_length, fade, unknown, to, to_length) {
      let i = 0, x = 0, y = 0, color = 0, far_x = 0, far_y = 0, opacity = 0, still = 0, still$1 = 0, still$2 = 0, still$3 = 0, safe = false, safe$1 = false, once = false, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, once$7 = 0, still$4 = false, still$5 = false;
      still = from_cols;
      still$1 = from_rows;
      still$2 = around_cols;
      still$3 = around_rows;
      once = (0 >= to_length);
      if (!(once || ((to_length - 1) < xs_length))) throw $stop("place", 69);
      if (!(once || ((to_length - 1) < ys_length))) throw $stop("place", 70);
      once$1 = (to_length - 1);
      safe = (once$1 < xs_length);
      safe$1 = (once$1 < ys_length);
      still$4 = !safe;
      still$5 = !safe$1;
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        once$4 = xs[i];
        x = Math.floor(once$4);
        once$5 = ys[i];
        y = Math.floor(once$5);
        color = unknown;
        if (((((x >= 0) ? (y >= 0) : false) ? (x < still) : false) ? (y < still$1) : false)) {
          once$2 = $i32(y);
          if (!(once$2 >>> 0 < from_rows)) throw $stop("place", 73);
          once$3 = $i32(x);
          if (!(once$3 >>> 0 < from_cols)) throw $stop("place", 73);
          color = from[(Math.imul(once$2, from_cols) + once$3 | 0)];
        } else {
          if (still$4) {
            if (!(i >>> 0 < xs_length)) throw $stop("place", 75);
          }
          far_x = Math.floor(((once$4 - left) * scale_x));
          if (still$5) {
            if (!(i >>> 0 < ys_length)) throw $stop("place", 76);
          }
          far_y = Math.floor(((once$5 - top) * scale_y));
          if (((((far_x >= 0) ? (far_y >= 0) : false) ? (far_x < still$2) : false) ? (far_y < still$3) : false)) {
            once$6 = $i32(far_y);
            if (!(once$6 >>> 0 < around_rows)) throw $stop("place", 78);
            once$7 = $i32(far_x);
            if (!(once$7 >>> 0 < around_cols)) throw $stop("place", 78);
            color = around[(Math.imul(once$6, around_cols) + once$7 | 0)];
          }
        }
        opacity = (color >>> 24);
        if ((opacity !== 0)) {
          to[i] = ((((color & 16777215) >>> 0) | ((($i32($nearest(Math.max(0, Math.min((opacity * fade), 255)))) >>> 0) << 24) >>> 0)) >>> 0);
        }
      }
    }
    function frame(from, from_rows, from_cols, around, around_rows, around_cols, around_left, around_top, scale_x, scale_y, xs, xs_length, ys, ys_length, u, u_rows, u_cols, v, v_rows, v_cols, block, left, top, part, fade, unknown, to, to_length) {
      let bx = null, by = null, x0 = null, y0 = null, y = 0, from$1 = 0, to$2 = 0, row_x_size = 0, row_y_size = 0, still = null, still$1 = null, still$2 = null, still$3 = null, still$4 = null, still$5 = null, still$6 = null, still$7 = null, once = false;
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 93);
      bx = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 94);
      by = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 95);
      x0 = new Int32Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 96);
      y0 = new Int32Array(from_cols);
      still = bx;
      still$1 = by;
      still$2 = x0;
      still$3 = y0;
      still$4 = u;
      still$5 = v;
      still$6 = from;
      still$7 = around;
      for (y = 0; y < from_rows; y += 1) {
        from$1 = Math.imul(y, from_cols);
        to$2 = Math.imul((y + 1 | 0), from_cols);
        if (!(once = ((from$1 >>> 0) <= (to$2 >>> 0)))) throw $stop("place", 98);
        if (!((to$2 >>> 0) <= (xs_length >>> 0))) throw $stop("place", 98);
        row_x_size = (to$2 - from$1 | 0);
        if (!once) throw $stop("place", 99);
        if (!((to$2 >>> 0) <= (ys_length >>> 0))) throw $stop("place", 99);
        row_y_size = row_x_size;
        find_blocks(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, u_cols, u_rows, block, left, top, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols);
        trace_row(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols, still$4, u_rows, u_cols, still$5, v_rows, v_cols, part);
        if (!once) throw $stop("place", 102);
        if (!((to$2 >>> 0) <= (to_length >>> 0))) throw $stop("place", 102);
        paint_row(still$6, from_rows, from_cols, still$7, around_rows, around_cols, around_left, around_top, scale_x, scale_y, xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, fade, unknown, to.subarray(from$1), row_x_size);
      }
    }
    return { $reset: reset$, frame: frame };
  },
});
