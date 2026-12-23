// Made by `npm run stormy` from levels.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Levels {
  /**
   * Levels of 8 bits, for a `top` up to 255.
   * @param values NaN when missing
   * @param to written to
   */
  encode8(values: Input<Float32Array>, low: number, step: number, top: number, to: Input<Uint8Array | Uint8ClampedArray>): void;
  /**
   * The same on 16 bits.
   * @param values NaN when missing
   * @param to written to
   */
  encode16(values: Input<Float32Array>, low: number, step: number, top: number, to: Input<Uint16Array>): void;
}

export const levels = /* @__PURE__ */ program<Levels>({
  name: "levels",
  shapes: {"encode8":{"params":[{"name":"values","shape":"list","num":"f32","out":false},{"name":"low","shape":"value","num":"f64","out":false},{"name":"step","shape":"value","num":"f64","out":false},{"name":"top","shape":"value","num":"i32","out":false},{"name":"to","shape":"list","num":"u8","out":true}],"returns":[]},"encode16":{"params":[{"name":"values","shape":"list","num":"f32","out":false},{"name":"low","shape":"value","num":"f64","out":false},{"name":"step","shape":"value","num":"f64","out":false},{"name":"top","shape":"value","num":"i32","out":false},{"name":"to","shape":"list","num":"u16","out":true}],"returns":[]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function level(value, low, step, top) {
      let l = 0, once = 0;
      l = (2 + Math.round(((value - low) / step)));
      once = top;
      return $i32(((l < 2) ? 2 : ((l > once) ? once : l)));
    }
    function encode8(values, values_length, low, step, top, to, to_length) {
      let i = 0, v = 0, level$1 = 0, l = 0, still = 0, safe = false, once = 0, once$1 = false, once$2 = 0, still$1 = false;
      still = top;
      once$1 = (0 >= to_length);
      once = to_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 12);
      if (!(once$1 || ((once - 1) < values_length))) throw $stop("place", 13);
      once$2 = once;
      safe = ((once$2 - 1) < once$2);
      still$1 = !safe;
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        v = values[i];
        if ((v === v)) {
          if (still$1) {
            if (!(i >>> 0 < to_length)) throw $stop("place", 14);
          }
          l = (2 + Math.round(((v - low) / step)));
          level$1 = $i32(((l < 2) ? 2 : ((l > still) ? still : l)));
          to[i] = (level$1 & 255);
        }
      }
    }
    function encode16(values, values_length, low, step, top, to, to_length) {
      let i = 0, v = 0, level$1 = 0, l = 0, still = 0, safe = false, once = 0, once$1 = false, once$2 = 0, still$1 = false;
      still = top;
      once$1 = (0 >= to_length);
      once = to_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 21);
      if (!(once$1 || ((once - 1) < values_length))) throw $stop("place", 22);
      once$2 = once;
      safe = ((once$2 - 1) < once$2);
      still$1 = !safe;
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        v = values[i];
        if ((v === v)) {
          if (still$1) {
            if (!(i >>> 0 < to_length)) throw $stop("place", 23);
          }
          l = (2 + Math.round(((v - low) / step)));
          level$1 = $i32(((l < 2) ? 2 : ((l > still) ? still : l)));
          to[i] = (level$1 & 65535);
        }
      }
    }
    return { $reset: reset$, encode8: encode8, encode16: encode16 };
  },
});
