// Made by `npm run stormy` from debris.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Debris {
  /**
   * The probability of debris, from the echo, its correlation coefficient and its
   * ZDR. Rotation and the spread of the winds in the gate add to it when known.
   * @param echo in dBZ, NaN when missing
   * @param cc NaN when missing
   * @param zdr in dB, NaN when missing
   * @param nrot NaN when missing
   * @param spread in mps, NaN when missing
   * @param to written to, in percent, NaN when missing
   */
  probability(echo: Input<Float32Array>, cc: Input<Float32Array>, zdr: Input<Float32Array>, nrot: Input<Float32Array>, spread: Input<Float32Array>, to: Input<Float32Array>): void;
}

export const debris = /* @__PURE__ */ program<Debris>({
  name: "debris",
  shapes: {"probability":{"params":[{"name":"echo","shape":"list","num":"f32","out":false},{"name":"cc","shape":"list","num":"f32","out":false},{"name":"zdr","shape":"list","num":"f32","out":false},{"name":"nrot","shape":"list","num":"f32","out":false},{"name":"spread","shape":"list","num":"f32","out":false},{"name":"to","shape":"list","num":"f32","out":true}],"returns":[]}},
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function ramp(x, a, b) {
      return ((x <= a) ? 0 : ((x >= b) ? 1 : ((x - a) / (b - a))));
    }
    function trapezoid(x, a, b, c, d) {
      return (((x <= a) ? true : (x >= d)) ? 0 : ((x < b) ? ((x - a) / (b - a)) : ((x <= c) ? 1 : ((d - x) / (d - c)))));
    }
    function probability(echo, echo_length, cc, cc_length, zdr, zdr_length, nrot, nrot_length, spread, spread_length, to, to_length) {
      let i = 0, dbz = 0, c = 0, db = 0, ramp$1 = 0, trapezoid$1 = 0, trapezoid$2 = 0, p = 0, n = 0, ramp$2 = 0, w = 0, ramp$3 = 0, x$3 = 0, safe = false, safe$1 = false, safe$2 = false, safe$3 = false, safe$4 = false, once = 0, once$1 = false, once$2 = 0, once$3 = 0, once$4 = 0, still = false, still$1 = false, still$2 = false, still$3 = false, still$4 = false;
      once$1 = (0 >= to_length);
      once = to_length;
      if (!(once$1 || ((once - 1) < once))) throw $stop("place", 18);
      if (!(once$1 || ((once - 1) < echo_length))) throw $stop("place", 19);
      once$3 = once;
      once$2 = (once$3 - 1);
      safe = (once$2 < cc_length);
      safe$1 = (once$2 < zdr_length);
      safe$2 = (once$2 < nrot_length);
      safe$3 = (once$2 < spread_length);
      safe$4 = (once$2 < once$3);
      still = !safe;
      still$1 = !safe$1;
      still$2 = !safe$2;
      still$3 = !safe$3;
      still$4 = !safe$4;
      for (i = 0; i < to_length; i++) {
        to[i] = NaN;
        dbz = echo[i];
        if ((dbz === dbz)) {
          if (still) {
            if (!(i >>> 0 < cc_length)) throw $stop("place", 20);
          }
          c = cc[i];
          if ((c === c)) {
            if (still$1) {
              if (!(i >>> 0 < zdr_length)) throw $stop("place", 21);
            }
            db = zdr[i];
            if ((db === db)) {
              ramp$1 = ((dbz <= 25) ? 0 : ((dbz >= 35) ? 1 : ((dbz - 25) / 10)));
              once$4 = c;
              trapezoid$1 = (((c <= 0) ? true : (once$4 >= 0.92)) ? 0 : ((once$4 < 0.2) ? ((once$4 - 0) / 0.2) : ((once$4 <= 0.85) ? 1 : ((0.92 - once$4) / 0.07000000000000006))));
              trapezoid$2 = (((db <= (-3.5)) ? true : (db >= 2.5)) ? 0 : ((db < (-2)) ? ((db - (-3.5)) / 1.5) : ((db <= 1.5) ? 1 : (2.5 - db))));
              p = (((0.3 * ramp$1) + (0.4 * trapezoid$1)) + (0.2 * trapezoid$2));
              if (still$2) {
                if (!(i >>> 0 < nrot_length)) throw $stop("place", 23);
              }
              n = nrot[i];
              if ((n === n)) {
                x$3 = Math.abs(n);
                ramp$2 = ((x$3 <= 0.5) ? 0 : ((x$3 >= 1.5) ? 1 : (x$3 - 0.5)));
                p = (p + (0.06 * ramp$2));
              }
              if (still$3) {
                if (!(i >>> 0 < spread_length)) throw $stop("place", 24);
              }
              w = spread[i];
              if ((w === w)) {
                ramp$3 = ((w <= 4) ? 0 : ((w >= 8) ? 1 : ((w - 4) * 0.25)));
                p = (p + (0.04 * ramp$3));
              }
              if (still$4) {
                if (!(i >>> 0 < to_length)) throw $stop("place", 25);
              }
              to[i] = (100 * p);
            }
          }
        }
      }
    }
    return { $reset: reset$, probability: probability };
  },
});
