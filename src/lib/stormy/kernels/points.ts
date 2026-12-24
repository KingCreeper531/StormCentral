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
      let rise = 0, run = 0, from = 0, till = 0, g = 0, r = 0, up = 0, along = 0, once = 0;
      once = (elevation * 0.017453292519943295);
      rise = Math.sin(once);
      run = Math.cos(once);
      from = ground_length;
      till = (-1);
      if (!((0 >= ground_length) || ((ground_length - 1) < height_length))) throw $stop("place", 27);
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
      if (!(till !== 2147483647)) throw $stop("size", 41);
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
      let n = 0, i = 0, either = false, once = 0;
      n = 0;
      for (i = 0; i < data_length; i++) {
        once = data[i];
        if ((once >= low)) {
          either = (once <= high);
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
      let slices = 0, none = 0, n = 0, v = 0, fine = false, either = 0, p = 0, k = 0, either$1 = false, either$2 = 0, f = 0, still = 0, once = false, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0;
      slices = (start_length + (-1) | 0);
      none = (low_length + (-1) | 0);
      still = slices;
      once = (0 >= values_length);
      if (!(once || ((values_length - 1) < value_length))) throw $stop("place", 167);
      if (!(once || (((0 + (values_length * 3)) - 3) < colors_length))) throw $stop("place", 174);
      if (!(once || (((1 + (values_length * 3)) - 3) < colors_length))) throw $stop("place", 175);
      if (!(once || (((2 + (values_length * 3)) - 3) < colors_length))) throw $stop("place", 176);
      for (n = 0; n < values_length; n++) {
        v = value[n];
        values[n] = v;
        fine = ((v < Infinity) ? (v > (-Infinity)) : false);
        if ((fine ? (v >= bottom) : false)) {
          once$1 = $i32(Math.min(((v - bottom) * per), still));
          if (!(once$1 >>> 0 < start_length)) throw $stop("place", 170);
          either = start[once$1];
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
        once$2 = Math.imul(p, 3);
        if (!(once$2 >>> 0 < shades_length)) throw $stop("place", 174);
        if (!(once$2 >>> 0 < change_length)) throw $stop("place", 174);
        once$4 = Math.imul(n, 3);
        colors[once$4] = ($i32(Math.round((shades[once$2] + (f * change[once$2])))) & 255);
        once$3 = (once$2 + 1 | 0);
        if (!(once$3 >>> 0 < shades_length)) throw $stop("place", 175);
        if (!(once$3 >>> 0 < change_length)) throw $stop("place", 175);
        colors[(once$4 + 1 | 0)] = ($i32(Math.round((shades[once$3] + (f * change[once$3])))) & 255);
        once$5 = (once$2 + 2 | 0);
        if (!(once$5 >>> 0 < shades_length)) throw $stop("place", 176);
        if (!(once$5 >>> 0 < change_length)) throw $stop("place", 176);
        colors[(once$4 + 2 | 0)] = ($i32(Math.round((shades[once$5] + (f * change[once$5])))) & 255);
      }
    }
    return { $reset: reset$, gates: gates, between: between, find: find, place: place, paint: paint };
  },
});
