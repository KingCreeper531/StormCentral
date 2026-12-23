// Made by `npm run stormy` from frames.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Frames {
  /**
   * How strong the echoes are, by the color wheel of a radar palette: blue 1,
   * green 2, yellow 3, red 4, magenta or white 5, less when they're see-through.
   * @param to written to
   */
  echoes(colors: Input<Uint32Array>, to: Input<Float32Array>): void;
  /**
   * Each place one step further back (a `part` of the motion between two scans),
   * and the picture from there.
   * @param xs written to, in px
   * @param ys written to, in px
   * @param u in px
   * @param v in px
   * @param block in px
   * @param left in px
   * @param top in px
   * @param to written to
   */
  frame(from: Grid<Uint32Array>, xs: Input<Float32Array>, ys: Input<Float32Array>, u: Grid<Float32Array>, v: Grid<Float32Array>, block: number, left: number, top: number, part: number, fade: number, to: Input<Uint32Array>): void;
}

export const frames = /* @__PURE__ */ program<Frames>({
  name: "frames",
  shapes: {"echoes":{"params":[{"name":"colors","shape":"list","num":"u32","out":false},{"name":"to","shape":"list","num":"f32","out":true}],"returns":[]},"frame":{"params":[{"name":"from","shape":"grid","num":"u32","out":false},{"name":"xs","shape":"list","num":"f32","out":true},{"name":"ys","shape":"list","num":"f32","out":true},{"name":"u","shape":"grid","num":"f32","out":false},{"name":"v","shape":"grid","num":"f32","out":false},{"name":"block","shape":"value","num":"f64","out":false},{"name":"left","shape":"value","num":"f64","out":false},{"name":"top","shape":"value","num":"f64","out":false},{"name":"part","shape":"value","num":"f64","out":false},{"name":"fade","shape":"value","num":"f64","out":false},{"name":"to","shape":"list","num":"u32","out":true}],"returns":[]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function echoes(colors, colors_length, to, to_length) {
      let i = 0, color = 0, opacity = 0, r = 0, g = 0, b = 0, most = 0, spread = 0, rank = 0, turn = 0, hue = 0, safe = false, once = 0, once$1 = false, once$2 = 0, once$3 = 0, still = false;
      once$1 = (0 >= to_length);
      once = to_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 8);
      if (!(once$1 || ((once - 1) < colors_length))) throw $stop("place", 9);
      once$2 = once;
      safe = ((once$2 - 1) < once$2);
      still = !safe;
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        color = colors[i];
        opacity = (color >>> 24);
        if ((opacity >= 32)) {
          r = (((color & 255) >>> 0) / 255);
          g = ((((color >>> 8) & 255) >>> 0) / 255);
          b = ((((color >>> 16) & 255) >>> 0) / 255);
          most = Math.max(Math.max(r, g), b);
          spread = (most - Math.min(Math.min(r, g), b));
          rank = ((most > 0.8) ? 5 : 1);
          if ((spread >= 0.15)) {
            turn = ((most === r) ? ((g - b) / spread) : ((most === g) ? (((b - r) / spread) + 2) : (((r - g) / spread) + 4)));
            once$3 = (turn * 60);
            hue = ((once$3 < 0) ? (once$3 + 360) : once$3);
            rank = ((hue >= 300) ? 5 : ((hue >= 150) ? (1 + ((240 - Math.min(240, hue)) / 90)) : ((hue >= 60) ? (2 + ((150 - hue) / 90)) : (3 + ((60 - hue) / 60)))));
          }
          if (still) {
            if (!(i >>> 0 < to_length)) throw $stop("place", 23);
          }
          to[i] = ((opacity / 255) * rank);
        }
      }
    }
    function find_blocks(xs, xs_length, ys, ys_length, cols, rows, block, left, top, bx, bx_length, by, by_length, x0, x0_length, y0, y0_length) {
      let i = 0, x = 0, y = 0, still = 0, still$1 = 0, once = 0, once$1 = false;
      still = (cols + (-1) | 0);
      still$1 = (rows + (-1) | 0);
      once$1 = (0 >= xs_length);
      once = xs_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 39);
      if (!(once$1 || ((once - 1) < ys_length))) throw $stop("place", 40);
      if (!(once$1 || ((once - 1) < bx_length))) throw $stop("place", 41);
      if (!(once$1 || ((once - 1) < by_length))) throw $stop("place", 42);
      if (!(once$1 || ((once - 1) < x0_length))) throw $stop("place", 43);
      if (!(once$1 || ((once - 1) < y0_length))) throw $stop("place", 44);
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
      let x1 = 0, y1 = 0, u00 = 0, u10 = 0, u01 = 0, u11 = 0, v00 = 0, v10 = 0, v01 = 0, v11 = 0, i = 0, fx = 0, fy = 0, w00 = 0, w10 = 0, w01 = 0, w11 = 0, still = 0, still$1 = 0, still$2 = 0, still$3 = 0, still$4 = 0, still$5 = 0, still$6 = 0, still$7 = 0, still$8 = 0, still$9 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = false, once$5 = 0, once$6 = 0, once$7 = 0;
      x1 = Math.min((u_cols + (-1) | 0), (x0 + 1 | 0));
      y1 = Math.min((u_rows + (-1) | 0), (y0 + 1 | 0));
      if (!(y0 >>> 0 < u_rows)) throw $stop("place", 52);
      if (!(x0 >>> 0 < u_cols)) throw $stop("place", 52);
      once = Math.imul(y0, u_cols);
      u00 = u[(once + x0 | 0)];
      if (!(x1 >>> 0 < u_cols)) throw $stop("place", 53);
      u10 = u[(once + x1 | 0)];
      if (!(y1 >>> 0 < u_rows)) throw $stop("place", 54);
      once$1 = Math.imul(y1, u_cols);
      u01 = u[(once$1 + x0 | 0)];
      u11 = u[(once$1 + x1 | 0)];
      if (!(y0 >>> 0 < v_rows)) throw $stop("place", 56);
      if (!(x0 >>> 0 < v_cols)) throw $stop("place", 56);
      once$2 = Math.imul(y0, v_cols);
      v00 = v[(once$2 + x0 | 0)];
      if (!(x1 >>> 0 < v_cols)) throw $stop("place", 57);
      v10 = v[(once$2 + x1 | 0)];
      if (!(y1 >>> 0 < v_rows)) throw $stop("place", 58);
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
      if (!(once$4 || ((xs_length - 1) < bx_length))) throw $stop("place", 61);
      if (!(once$4 || ((xs_length - 1) < by_length))) throw $stop("place", 62);
      once$5 = xs_length;
      if (!(once$4 || ((once$5 - 1) < once$5))) throw $stop("place", 67);
      if (!(once$4 || ((once$5 - 1) < ys_length))) throw $stop("place", 68);
      for (i = 0; i < xs_length; i++) {
        fx = (bx[i] - still);
        fy = (by[i] - still$1);
        once$7 = (1 - fx);
        once$6 = (1 - fy);
        w00 = (once$7 * once$6);
        w10 = (fx * once$6);
        w01 = (once$7 * fy);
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
        if (!(from >>> 0 < x0_length)) throw $stop("place", 76);
        x = x0[from];
        if (!(from >>> 0 < y0_length)) throw $stop("place", 77);
        y = y0[from];
        end = (from + 1 | 0);
        L2: for (;;) {
          if ((end >= xs_length)) {
            break L2;
          }
          if (!(end >>> 0 < x0_length)) throw $stop("place", 80);
          if ((x0[end] !== x)) {
            either = true;
          } else {
            if (!(end >>> 0 < y0_length)) throw $stop("place", 80);
            either = (y0[end] !== y);
          }
          if (either) {
            break L2;
          }
          end = (end + 1 | 0);
        }
        from$1 = from;
        to = end;
        if (!((from$1 >>> 0) <= (to >>> 0))) throw $stop("place", 83);
        if (!((to >>> 0) <= (xs_length >>> 0))) throw $stop("place", 83);
        from$2 = from;
        to$1 = end;
        if (!((from$2 >>> 0) <= (to$1 >>> 0))) throw $stop("place", 83);
        if (!((to$1 >>> 0) <= (ys_length >>> 0))) throw $stop("place", 83);
        from$3 = from;
        to$2 = end;
        if (!((from$3 >>> 0) <= (to$2 >>> 0))) throw $stop("place", 83);
        if (!((to$2 >>> 0) <= (bx_length >>> 0))) throw $stop("place", 83);
        from$4 = from;
        to$3 = end;
        if (!((from$4 >>> 0) <= (to$3 >>> 0))) throw $stop("place", 83);
        if (!((to$3 >>> 0) <= (by_length >>> 0))) throw $stop("place", 83);
        trace(xs.subarray(from$1), (to - from$1 | 0), ys.subarray(from$2), (to$1 - from$2 | 0), bx.subarray(from$3), (to$2 - from$3 | 0), by.subarray(from$4), (to$3 - from$4 | 0), still, u_rows, u_cols, still$1, v_rows, v_cols, x, y, part);
        from = end;
      }
    }
    function paint_row(from, from_rows, from_cols, xs, xs_length, ys, ys_length, fade, to, to_length) {
      let i = 0, x = 0, y = 0, color = 0, opacity = 0, still = 0, still$1 = 0, safe = false, once = 0, once$1 = false, once$2 = 0, once$3 = 0, once$4 = 0, still$2 = false;
      still = from_cols;
      still$1 = from_rows;
      once$1 = (0 >= to_length);
      once = to_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 92);
      if (!(once$1 || ((once - 1) < xs_length))) throw $stop("place", 93);
      if (!(once$1 || ((once - 1) < ys_length))) throw $stop("place", 94);
      once$2 = once;
      safe = ((once$2 - 1) < once$2);
      still$2 = !safe;
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        x = Math.floor(xs[i]);
        y = Math.floor(ys[i]);
        if (((((x >= 0) ? (y >= 0) : false) ? (x < still) : false) ? (y < still$1) : false)) {
          once$3 = $i32(y);
          if (!(once$3 >>> 0 < from_rows)) throw $stop("place", 96);
          once$4 = $i32(x);
          if (!(once$4 >>> 0 < from_cols)) throw $stop("place", 96);
          color = from[(Math.imul(once$3, from_cols) + once$4 | 0)];
          opacity = (color >>> 24);
          if ((opacity !== 0)) {
            if (still$2) {
              if (!(i >>> 0 < to_length)) throw $stop("place", 99);
            }
            to[i] = ((((color & 16777215) >>> 0) | ((($i32($nearest(Math.max(0, Math.min((opacity * fade), 255)))) >>> 0) << 24) >>> 0)) >>> 0);
          }
        }
      }
    }
    function frame(from, from_rows, from_cols, xs, xs_length, ys, ys_length, u, u_rows, u_cols, v, v_rows, v_cols, block, left, top, part, fade, to, to_length) {
      let bx = null, by = null, x0 = null, y0 = null, y = 0, from$1 = 0, to$2 = 0, row_x_size = 0, row_y_size = 0, still = null, still$1 = null, still$2 = null, still$3 = null, still$4 = null, still$5 = null, still$6 = null, once = false;
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 107);
      bx = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 108);
      by = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 109);
      x0 = new Int32Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 110);
      y0 = new Int32Array(from_cols);
      still = bx;
      still$1 = by;
      still$2 = x0;
      still$3 = y0;
      still$4 = u;
      still$5 = v;
      still$6 = from;
      for (y = 0; y < from_rows; y += 1) {
        from$1 = Math.imul(y, from_cols);
        to$2 = Math.imul((y + 1 | 0), from_cols);
        if (!(once = ((from$1 >>> 0) <= (to$2 >>> 0)))) throw $stop("place", 112);
        if (!((to$2 >>> 0) <= (xs_length >>> 0))) throw $stop("place", 112);
        row_x_size = (to$2 - from$1 | 0);
        if (!once) throw $stop("place", 113);
        if (!((to$2 >>> 0) <= (ys_length >>> 0))) throw $stop("place", 113);
        row_y_size = row_x_size;
        find_blocks(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, u_cols, u_rows, block, left, top, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols);
        trace_row(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols, still$4, u_rows, u_cols, still$5, v_rows, v_cols, part);
        if (!once) throw $stop("place", 116);
        if (!((to$2 >>> 0) <= (to_length >>> 0))) throw $stop("place", 116);
        paint_row(still$6, from_rows, from_cols, xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, fade, to.subarray(from$1), row_x_size);
      }
    }
    return { $reset: reset$, echoes: echoes, frame: frame };
  },
});
