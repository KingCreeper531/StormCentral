// Made by `npm run stormy` from points.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Points {
  /**
   * Where the gates of a tilt are: along the ground, and how high above the
   * antenna. Gives back the first and the last one that far out (from `near` to
   * `far`); the last is -1 when there's none.
   * @param first in km
   * @param gate in km
   * @param elevation in deg
   * @param near in km
   * @param far in km
   * @param ground written to, in km
   * @param height written to, in km
   */
  gates(first: number, gate: number, elevation: number, near: number, far: number, ground: Input<Float32Array>, height: Input<Float32Array>): [number, number];
  /**
   * What's over each of those gates on the next tilt: which gate that is, how far
   * up, and how many points fit between them (0: they touch, or are too far apart).
   * @param ground in km
   * @param height in km
   * @param antenna in km
   * @param first in km
   * @param gate in km
   * @param elevation in deg
   * @param higher in km
   * @param above written to
   * @param lift written to, in km
   * @param more written to
   */
  between(ground: Input<Float32Array>, height: Input<Float32Array>, antenna: number, from: number, till: number, first: number, gate: number, gates: number, elevation: number, higher: number, above: Input<Int32Array>, lift: Input<Float64Array>, more: Input<Int32Array>): void;
  /**
   * Finds a tilt's gates in the circle with at least that much, and counts the
   * points they give: each one, and the ones between it and the tilt above where
   * that has it too. `row` and `overRow` say where each radial starts on both
   * (-1: not there), `sine` and `cosine` which way it points. No level outside
   * `low` to `high` has that much.
   * The gates go into `hits` from number `first` on, and where each radial's end
   * into `ends`. Gives back where the last one's end and how many points there
   * are, or -1 when they don't fit.
   * @param levels NaN when missing
   * @param overLevels NaN when missing
   * @param ground in km
   * @param east in km
   * @param north in km
   * @param radius in km
   * @param hits written to
   * @param ends written to
   */
  find(data: Input<Uint8Array | Uint8ClampedArray>, wide: boolean, levels: Input<Float32Array>, low: number, high: number, row: Input<Int32Array>, over: Input<Uint8Array | Uint8ClampedArray>, overWide: boolean, overLevels: Input<Float32Array>, overRow: Input<Int32Array>, sine: Input<Float64Array>, cosine: Input<Float64Array>, ground: Input<Float32Array>, above: Input<Int32Array>, more: Input<Int32Array>, from: number, till: number, stride: number, east: number, north: number, radius: number, least: number, first: number, hits: Input<Int32Array>, ends: Input<Int32Array>): [number, number];
  /**
   * The points of the gates `find` found: where they are, how big (at least
   * `deep`, and as wide as the radial is there), and their values.
   * @param levels NaN when missing
   * @param overLevels NaN when missing
   * @param ground in km
   * @param height in km
   * @param lift in km
   * @param east in km
   * @param north in km
   * @param antenna in km
   * @param deep in km
   * @param positions written to, in km
   * @param sizes written to, in km
   * @param value written to
   */
  place(data: Input<Uint8Array | Uint8ClampedArray>, wide: boolean, levels: Input<Float32Array>, row: Input<Int32Array>, over: Input<Uint8Array | Uint8ClampedArray>, overWide: boolean, overLevels: Input<Float32Array>, overRow: Input<Int32Array>, sine: Input<Float64Array>, cosine: Input<Float64Array>, width: Input<Float64Array>, ground: Input<Float32Array>, height: Input<Float32Array>, above: Input<Int32Array>, lift: Input<Float64Array>, more: Input<Int32Array>, east: number, north: number, antenna: number, deep: number, first: number, hits: Input<Int32Array>, ends: Input<Int32Array>, positions: Input<Float32Array>, sizes: Input<Float32Array>, value: Input<Float64Array>): void;
  /**
   * The values as 32-bit numbers, and their colors from a scale. Its parts go up:
   * each starts at `low`, is `wide`, and ends at `high`; its color starts at
   * `shades` (red, green and blue) and changes by `change`. The first part is
   * everything under the scale, the last one what isn't a number. `start` says
   * which part to begin with in each slice of the scale (`per` slices to 1, from
   * `bottom` on), and `most` how many parts further it can be.
   * @param values written to
   * @param colors written to
   */
  paint(value: Input<Float64Array>, bottom: number, low: Input<Float64Array>, wide: Input<Float64Array>, high: Input<Float64Array>, shades: Input<Float64Array>, change: Input<Float64Array>, start: Input<Int32Array>, per: number, most: number, values: Input<Float32Array>, colors: Input<Uint8Array | Uint8ClampedArray>): void;
}

export const points = /* @__PURE__ */ program<Points>({
  name: "points",
  shapes: {"gates":{"params":[{"name":"first","shape":"value","num":"f64","out":false},{"name":"gate","shape":"value","num":"f64","out":false},{"name":"elevation","shape":"value","num":"f64","out":false},{"name":"near","shape":"value","num":"f64","out":false},{"name":"far","shape":"value","num":"f64","out":false},{"name":"ground","shape":"list","num":"f32","out":true},{"name":"height","shape":"list","num":"f32","out":true}],"returns":["i32","i32"]},"between":{"params":[{"name":"ground","shape":"list","num":"f32","out":false},{"name":"height","shape":"list","num":"f32","out":false},{"name":"antenna","shape":"value","num":"f64","out":false},{"name":"from","shape":"value","num":"i32","out":false},{"name":"till","shape":"value","num":"i32","out":false},{"name":"first","shape":"value","num":"f64","out":false},{"name":"gate","shape":"value","num":"f64","out":false},{"name":"gates","shape":"value","num":"i32","out":false},{"name":"elevation","shape":"value","num":"f64","out":false},{"name":"higher","shape":"value","num":"f64","out":false},{"name":"above","shape":"list","num":"i32","out":true},{"name":"lift","shape":"list","num":"f64","out":true},{"name":"more","shape":"list","num":"i32","out":true}],"returns":[]},"find":{"params":[{"name":"data","shape":"list","num":"u8","out":false},{"name":"wide","shape":"value","num":"bool","out":false},{"name":"levels","shape":"list","num":"f32","out":false},{"name":"low","shape":"value","num":"i32","out":false},{"name":"high","shape":"value","num":"i32","out":false},{"name":"row","shape":"list","num":"i32","out":false},{"name":"over","shape":"list","num":"u8","out":false},{"name":"overWide","shape":"value","num":"bool","out":false},{"name":"overLevels","shape":"list","num":"f32","out":false},{"name":"overRow","shape":"list","num":"i32","out":false},{"name":"sine","shape":"list","num":"f64","out":false},{"name":"cosine","shape":"list","num":"f64","out":false},{"name":"ground","shape":"list","num":"f32","out":false},{"name":"above","shape":"list","num":"i32","out":false},{"name":"more","shape":"list","num":"i32","out":false},{"name":"from","shape":"value","num":"i32","out":false},{"name":"till","shape":"value","num":"i32","out":false},{"name":"stride","shape":"value","num":"i32","out":false},{"name":"east","shape":"value","num":"f64","out":false},{"name":"north","shape":"value","num":"f64","out":false},{"name":"radius","shape":"value","num":"f64","out":false},{"name":"least","shape":"value","num":"f64","out":false},{"name":"first","shape":"value","num":"i32","out":false},{"name":"hits","shape":"list","num":"i32","out":true},{"name":"ends","shape":"list","num":"i32","out":true}],"returns":["i32","i32"]},"place":{"params":[{"name":"data","shape":"list","num":"u8","out":false},{"name":"wide","shape":"value","num":"bool","out":false},{"name":"levels","shape":"list","num":"f32","out":false},{"name":"row","shape":"list","num":"i32","out":false},{"name":"over","shape":"list","num":"u8","out":false},{"name":"overWide","shape":"value","num":"bool","out":false},{"name":"overLevels","shape":"list","num":"f32","out":false},{"name":"overRow","shape":"list","num":"i32","out":false},{"name":"sine","shape":"list","num":"f64","out":false},{"name":"cosine","shape":"list","num":"f64","out":false},{"name":"width","shape":"list","num":"f64","out":false},{"name":"ground","shape":"list","num":"f32","out":false},{"name":"height","shape":"list","num":"f32","out":false},{"name":"above","shape":"list","num":"i32","out":false},{"name":"lift","shape":"list","num":"f64","out":false},{"name":"more","shape":"list","num":"i32","out":false},{"name":"east","shape":"value","num":"f64","out":false},{"name":"north","shape":"value","num":"f64","out":false},{"name":"antenna","shape":"value","num":"f64","out":false},{"name":"deep","shape":"value","num":"f64","out":false},{"name":"first","shape":"value","num":"i32","out":false},{"name":"hits","shape":"list","num":"i32","out":false},{"name":"ends","shape":"list","num":"i32","out":false},{"name":"positions","shape":"list","num":"f32","out":true},{"name":"sizes","shape":"list","num":"f32","out":true},{"name":"value","shape":"list","num":"f64","out":true}],"returns":[]},"paint":{"params":[{"name":"value","shape":"list","num":"f64","out":false},{"name":"bottom","shape":"value","num":"f64","out":false},{"name":"low","shape":"list","num":"f64","out":false},{"name":"wide","shape":"list","num":"f64","out":false},{"name":"high","shape":"list","num":"f64","out":false},{"name":"shades","shape":"list","num":"f64","out":false},{"name":"change","shape":"list","num":"f64","out":false},{"name":"start","shape":"list","num":"i32","out":false},{"name":"per","shape":"value","num":"f64","out":false},{"name":"most","shape":"value","num":"i32","out":false},{"name":"values","shape":"list","num":"f32","out":true},{"name":"colors","shape":"list","num":"u8","out":true}],"returns":[]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function gates(first, gate, elevation, near, far, ground, ground_length, height, height_length) {
      let rise = 0, run = 0, from = 0, till = 0, g = 0, r = 0, up = 0, along = 0, once = 0, once$1 = 0, once$2 = false;
      once = (elevation * 0.017453292519943295);
      rise = Math.sin(once);
      run = Math.cos(once);
      from = ground_length;
      till = (-1);
      once$2 = (0 >= ground_length);
      once$1 = ground_length;
      if (!(once$2 || ((once$1 - 1) < once$1))) throw $stop("place", 26);
      if (!(once$2 || ((once$1 - 1) < height_length))) throw $stop("place", 27);
      for (g = 0; g < ground_length; g += 1) {
        r = (first + (g * gate));
        up = ((Math.sqrt((((r * r) + 72159561.11942653) + (((2 * r) * 8494.678399999999) * rise)))) - 8494.678399999999);
        along = (8494.678399999999 * Math.asin(((r * run) / (8494.678399999999 + up))));
        ground[g] = along;
        height[g] = up;
        if (((along >= near) ? (along <= far) : false)) {
          from = Math.min(from, g);
          till = g;
        }
      }
      return [from, till];
    }
    function between(ground, ground_length, height, height_length, antenna, from, till, first, gate, gates$1, elevation, higher, above, above_length, lift, lift_length, more, more_length) {
      let e = 0, rise = 0, to = 0, g = 0, around = 0, down = 0, r = 0, there = 0, up = 0, depth = 0, still = 0, once = false, once$1 = 0;
      e = (elevation * 0.017453292519943295);
      rise = Math.sin(e);
      to = (till + 1 | 0);
      still = gates$1;
      once = (from >= to);
      if (!(once || ((from >= 0) && ((to - 1) < more_length)))) throw $stop("place", 42);
      if (!(once || ((from >= 0) && ((to - 1) < ground_length)))) throw $stop("place", 43);
      for (g = from; g < to; g += 1) {
        more[g] = 0;
        once$1 = ground[g];
        around = (once$1 / 8494.678399999999);
        down = Math.cos((e + around));
        r = ((down <= 0) ? Infinity : ((8494.678399999999 * Math.sin(around)) / down));
        there = Math.round(((r - first) / gate));
        if (((there >= 0) ? (there < still) : false)) {
          if (!(g >>> 0 < height_length)) throw $stop("place", 48);
          up = ((((Math.sqrt((((r * r) + 72159561.11942653) + (((2 * r) * 8494.678399999999) * rise)))) - 8494.678399999999) + higher) - (antenna + height[g]));
          if (!(g >>> 0 < ground_length)) throw $stop("place", 49);
          depth = Math.max(0.25, ((once$1 * 0.95) * 0.017453292519943295));
          if (!(!(up > depth) ? true : (up > 4))) {
            if (!(g >>> 0 < above_length)) throw $stop("place", 51);
            above[g] = $i32(there);
            if (!(g >>> 0 < lift_length)) throw $stop("place", 52);
            lift[g] = up;
            if (!(g >>> 0 < more_length)) throw $stop("place", 53);
            more[g] = ($i32(Math.ceil((up / depth))) + (-1) | 0);
          }
        }
      }
    }
    function valueAt(data, data_length, wide, levels, levels_length, at) {
      let either = 0, once = 0, once$1 = 0;
      if (wide) {
        once = Math.imul(at, 2);
        if (!(once >>> 0 < data_length)) throw $stop("place", 59);
        once$1 = (once + 1 | 0);
        if (!(once$1 >>> 0 < data_length)) throw $stop("place", 59);
        either = (data[once] | (data[once$1] << 8));
      } else {
        if (!(at >>> 0 < data_length)) throw $stop("place", 59);
        either = data[at];
      }
      if (!(either >>> 0 < levels_length)) throw $stop("place", 59);
      return levels[either];
    }
    function anyOf(data, data_length, low, high) {
      let n = 0, i = 0, either = false, once = 0, once$1 = 0;
      n = 0;
      once = data_length;
      if (!((0 >= data_length) || ((once - 1) < once))) throw $stop("place", 65);
      for (i = 0; i < data_length; i++) {
        once$1 = data[i];
        if ((once$1 >= low)) {
          if (!(i >>> 0 < data_length)) throw $stop("place", 65);
          either = (once$1 <= high);
        } else {
          either = false;
        }
        n = ((either ? 1 : 0) + n | 0);
      }
      return (n > 0);
    }
    function find(data, data_length, wide, levels, levels_length, low, high, row, row_length, over, over_length, overWide, overLevels, overLevels_length, overRow, overRow_length, sine, sine_length, cosine, cosine_length, ground, ground_length, above, above_length, more, more_length, from, till, stride, east, north, radius, least, first, hits, hits_length, ends, ends_length) {
      let quick = false, gates$1 = 0, blocks = 0, n = 0, to = 0, q = 0, up = 0, b = 0, start = 0, end = 0, from$1 = 0, to$3 = 0, anyOf$1 = false, either = false, i = 0, g = 0, valueAt$1 = 0, x = 0, y = 0, either$1 = false, valueAt$2 = 0, w = 0, still$1 = false, still$2 = false, still$3 = 0, still$4 = false, still$5 = false, once = 0, once$1 = 0, still$6 = null, still$7 = null, still$8 = null, still$9 = null;
      quick = ((stride === 1) ? !wide : false);
      if (!(stride !== 0)) throw $stop("zero", 85);
      gates$1 = (((till - from | 0) / stride | 0) + 1 | 0);
      blocks = ((gates$1 + 63 | 0) / 64 | 0);
      n = 0;
      to = first;
      still$3 = (radius * radius);
      still$6 = data;
      still$7 = levels;
      still$8 = over;
      still$9 = overLevels;
      for (q = 0; q < row_length; q += 1) {
        if (!(q >>> 0 < overRow_length)) throw $stop("place", 90);
        up = overRow[q];
        still$5 = (q >>> 0 < row_length);
        still$1 = (q >>> 0 < sine_length);
        still$2 = (q >>> 0 < cosine_length);
        still$4 = (up >= 0);
        for (b = 0; b < blocks; b += 1) {
          start = Math.imul(b, 64);
          end = Math.min(gates$1, (start + 64 | 0));
          if (quick) {
            if (!still$5) throw $stop("place", 94);
            once = (row[q] + from | 0);
            from$1 = (once + start | 0);
            to$3 = (once + end | 0);
            if (!((from$1 >>> 0) <= (to$3 >>> 0))) throw $stop("place", 94);
            if (!((to$3 >>> 0) <= (data_length >>> 0))) throw $stop("place", 94);
            anyOf$1 = anyOf(data.subarray(from$1), (to$3 - from$1 | 0), low, high);
            either = !anyOf$1;
          } else {
            either = false;
          }
          if (!either) {
            if (!((start >= end) || still$5)) throw $stop("place", 97);
            for (i = start; i < end; i += 1) {
              g = (from + Math.imul(i, stride) | 0);
              valueAt$1 = valueAt(still$6, data_length, wide, still$7, levels_length, (row[q] + g | 0));
              if ((valueAt$1 === valueAt$1)) {
                if ((valueAt$1 >= least)) {
                  if (!(g >>> 0 < ground_length)) throw $stop("place", 99);
                  if (!still$1) throw $stop("place", 99);
                  once$1 = ground[g];
                  x = ((once$1 * sine[q]) - east);
                  if (!still$2) throw $stop("place", 100);
                  y = ((once$1 * cosine[q]) - north);
                  if (!(((x * x) + (y * y)) > still$3)) {
                    if ((to === hits_length)) {
                      return [(-1), 0];
                    }
                    if (!(to >>> 0 < hits_length)) throw $stop("place", 103);
                    hits[to] = g;
                    n = (n + 1 | 0);
                    if (still$4) {
                      if (!(g >>> 0 < more_length)) throw $stop("place", 105);
                      either$1 = (more[g] > 0);
                    } else {
                      either$1 = false;
                    }
                    if (either$1) {
                      if (!(g >>> 0 < above_length)) throw $stop("place", 106);
                      valueAt$2 = valueAt(still$8, over_length, overWide, still$9, overLevels_length, (up + above[g] | 0));
                      w = ((valueAt$2 !== valueAt$2) ? (-Infinity) : valueAt$2);
                      if ((w >= least)) {
                        hits[to] = (g | 1073741824);
                        if (!(g >>> 0 < more_length)) throw $stop("place", 109);
                        n = (n + more[g] | 0);
                      }
                    }
                    to = (to + 1 | 0);
                  }
                }
              }
            }
          }
        }
        if (!(q >>> 0 < ends_length)) throw $stop("place", 115);
        ends[q] = to;
      }
      return [to, n];
    }
    function place(data, data_length, wide, levels, levels_length, row, row_length, over, over_length, overWide, overLevels, overLevels_length, overRow, overRow_length, sine, sine_length, cosine, cosine_length, width, width_length, ground, ground_length, height, height_length, above, above_length, lift, lift_length, more, more_length, east, north, antenna, deep, first, hits, hits_length, ends, ends_length, positions, positions_length, sizes, sizes_length, value, value_length) {
      let n = 0, h = 0, q = 0, end = 0, hit = 0, g = 0, valueAt$1 = 0, v = 0, x = 0, y = 0, z = 0, size = 0, valueAt$2 = 0, w = 0, parts = 0, k = 0, still$2 = false, still$3 = 0, still$5 = 0, still$6 = false, still$7 = false, still$8 = false, still$9 = false, still$10 = false, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, still$11 = null, still$12 = null, still$13 = null, still$14 = null;
      n = 0;
      h = first;
      still$11 = data;
      still$12 = levels;
      still$13 = over;
      still$14 = overLevels;
      for (q = 0; q < row_length; q += 1) {
        if (!(q >>> 0 < ends_length)) throw $stop("place", 126);
        end = ends[q];
        still$6 = (q >>> 0 < row_length);
        still$7 = (q >>> 0 < sine_length);
        still$8 = (q >>> 0 < cosine_length);
        still$9 = (q >>> 0 < width_length);
        still$10 = (q >>> 0 < overRow_length);
        L2: for (;;) {
          if ((h >= end)) {
            break L2;
          }
          if (!(h >>> 0 < hits_length)) throw $stop("place", 128);
          hit = hits[h];
          h = (h + 1 | 0);
          g = (hit & 1073741823);
          if (!still$6) throw $stop("place", 131);
          valueAt$1 = valueAt(still$11, data_length, wide, still$12, levels_length, (row[q] + g | 0));
          v = ((valueAt$1 !== valueAt$1) ? 0 : valueAt$1);
          if (!(g >>> 0 < ground_length)) throw $stop("place", 132);
          if (!still$7) throw $stop("place", 132);
          once = ground[g];
          x = ((once * sine[q]) - east);
          if (!still$8) throw $stop("place", 133);
          y = ((once * cosine[q]) - north);
          if (!(g >>> 0 < height_length)) throw $stop("place", 134);
          z = (antenna + height[g]);
          if (!still$9) throw $stop("place", 135);
          size = Math.max(deep, (once * width[q]));
          once$1 = Math.imul(n, 3);
          if (!(once$1 >>> 0 < positions_length)) throw $stop("place", 136);
          once$4 = Math.fround(x);
          positions[once$1] = once$4;
          once$2 = (once$1 + 1 | 0);
          if (!(once$2 >>> 0 < positions_length)) throw $stop("place", 137);
          once$5 = Math.fround(y);
          positions[once$2] = once$5;
          once$3 = (once$1 + 2 | 0);
          if (!(once$3 >>> 0 < positions_length)) throw $stop("place", 138);
          positions[once$3] = z;
          if (!(n >>> 0 < sizes_length)) throw $stop("place", 139);
          once$6 = Math.fround(size);
          sizes[n] = once$6;
          if (!(n >>> 0 < value_length)) throw $stop("place", 140);
          value[n] = v;
          n = (n + 1 | 0);
          if ((hit >= 1073741824)) {
            if (!still$10) throw $stop("place", 143);
            if (!(g >>> 0 < above_length)) throw $stop("place", 143);
            valueAt$2 = valueAt(still$13, over_length, overWide, still$14, overLevels_length, (overRow[q] + above[g] | 0));
            w = ((valueAt$2 !== valueAt$2) ? 0 : valueAt$2);
            if (!(g >>> 0 < more_length)) throw $stop("place", 144);
            parts = (more[g] + 1 | 0);
            still$2 = (g >>> 0 < lift_length);
            still$3 = parts;
            still$5 = (w - v);
            if (!((1 >= parts) || still$2)) throw $stop("place", 148);
            for (k = 1; k < parts; k += 1) {
              once$7 = Math.imul(n, 3);
              if (!(once$7 >>> 0 < positions_length)) throw $stop("place", 146);
              positions[once$7] = once$4;
              once$8 = (once$7 + 1 | 0);
              if (!(once$8 >>> 0 < positions_length)) throw $stop("place", 147);
              positions[once$8] = once$5;
              once$9 = (once$7 + 2 | 0);
              if (!(once$9 >>> 0 < positions_length)) throw $stop("place", 148);
              once$10 = k;
              positions[once$9] = (z + ((lift[g] * once$10) / still$3));
              if (!(n >>> 0 < sizes_length)) throw $stop("place", 149);
              sizes[n] = once$6;
              if (!(n >>> 0 < value_length)) throw $stop("place", 150);
              value[n] = (v + ((still$5 * once$10) / still$3));
              n = (n + 1 | 0);
            }
          }
        }
      }
    }
    function paint(value, value_length, bottom, low, low_length, wide, wide_length, high, high_length, shades, shades_length, change, change_length, start, start_length, per, most, values, values_length, colors, colors_length) {
      let slices = 0, none = 0, n = 0, v = 0, fine = false, either = 0, p = 0, k = 0, either$1 = false, either$2 = 0, f = 0, still = 0, once = false, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0;
      slices = (start_length + (-1) | 0);
      none = (low_length + (-1) | 0);
      still = slices;
      once = (0 >= values_length);
      if (!(once || ((values_length - 1) < value_length))) throw $stop("place", 167);
      once$1 = values_length;
      if (!(once || ((once$1 - 1) < once$1))) throw $stop("place", 168);
      if (!(once || (((0 + (once$1 * 3)) - 3) < colors_length))) throw $stop("place", 174);
      if (!(once || (((1 + (once$1 * 3)) - 3) < colors_length))) throw $stop("place", 175);
      if (!(once || (((2 + (once$1 * 3)) - 3) < colors_length))) throw $stop("place", 176);
      for (n = 0; n < values_length; n++) {
        v = value[n];
        values[n] = v;
        fine = ((v < Infinity) ? (v > (-Infinity)) : false);
        if ((fine ? (v >= bottom) : false)) {
          once$2 = $i32(Math.min(((v - bottom) * per), still));
          if (!(once$2 >>> 0 < start_length)) throw $stop("place", 170);
          either = start[once$2];
        } else {
          either = 0;
        }
        p = either;
        for (k = 0; k < most; k += 1) {
          if ((p > 0)) {
            if (!(p >>> 0 < high_length)) throw $stop("place", 171);
            either$1 = (v > high[p]);
          } else {
            either$1 = false;
          }
          p = (p + (either$1 ? 1 : 0) | 0);
        }
        if (!fine) {
          p = none;
        }
        if (fine) {
          if (!(p >>> 0 < low_length)) throw $stop("place", 173);
          if (!(p >>> 0 < wide_length)) throw $stop("place", 173);
          either$2 = ((v - low[p]) / wide[p]);
        } else {
          either$2 = 0;
        }
        f = either$2;
        once$3 = Math.imul(p, 3);
        if (!(once$3 >>> 0 < shades_length)) throw $stop("place", 174);
        if (!(once$3 >>> 0 < change_length)) throw $stop("place", 174);
        once$5 = Math.imul(n, 3);
        colors[once$5] = ($i32(Math.round((shades[once$3] + (f * change[once$3])))) & 255);
        once$4 = (once$3 + 1 | 0);
        if (!(once$4 >>> 0 < shades_length)) throw $stop("place", 175);
        if (!(once$4 >>> 0 < change_length)) throw $stop("place", 175);
        colors[(once$5 + 1 | 0)] = ($i32(Math.round((shades[once$4] + (f * change[once$4])))) & 255);
        once$6 = (once$3 + 2 | 0);
        if (!(once$6 >>> 0 < shades_length)) throw $stop("place", 176);
        if (!(once$6 >>> 0 < change_length)) throw $stop("place", 176);
        colors[(once$5 + 2 | 0)] = ($i32(Math.round((shades[once$6] + (f * change[once$6])))) & 255);
      }
    }
    return { $reset: reset$, gates: gates, between: between, find: find, place: place, paint: paint };
  },
});
