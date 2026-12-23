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
