// Made by `npm run stormy` from trail.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Trail {
  /**
   * Gives back the lowest and the highest level of the trail.
   * @param best written to
   */
  add(now: Grid<Uint8Array | Uint8ClampedArray>, radial: Input<Int32Array>, from: number, to: number, shift: number, signed: boolean, middle: number, low: number, high: number, best: Grid<Uint8Array | Uint8ClampedArray>): [number, number];
  /**
   * The levels moved `down`, where there are any.
   * @param to written to
   */
  move(best: Input<Uint8Array | Uint8ClampedArray>, down: number, to: Input<Uint8Array | Uint8ClampedArray>): void;
  /**
   * @param best written to
   */
  rank8(now: Grid<Uint8Array | Uint8ClampedArray>, of$: Input<Uint16Array>, radial: Input<Int32Array>, from: number, to: number, shift: number, best: Grid<Uint16Array>): void;
  /**
   * @param best written to
   */
  rank16(now: Grid<Uint16Array>, of$: Input<Uint16Array>, radial: Input<Int32Array>, from: number, to: number, shift: number, best: Grid<Uint16Array>): void;
  /**
   * The weakest and the strongest number of the trail for values from 0 up, then for those below 0. The lowest and the
   * highest value are among them.
   */
  ends(best: Grid<Uint16Array>): [number, number, number, number];
  /**
   * The level for each number.
   * @param to written to
   */
  write8(best: Input<Uint16Array>, levels: Input<Uint8Array | Uint8ClampedArray>, to: Input<Uint8Array | Uint8ClampedArray>): void;
  /**
   * @param to written to
   */
  write16(best: Input<Uint16Array>, levels: Input<Uint16Array>, to: Input<Uint16Array>): void;
}

export const trail = /* @__PURE__ */ program<Trail>({
  name: "trail",
  shapes: {"add":{"params":[{"name":"now","shape":"grid","num":"u8","out":false},{"name":"radial","shape":"list","num":"i32","out":false},{"name":"from","shape":"value","num":"i32","out":false},{"name":"to","shape":"value","num":"i32","out":false},{"name":"shift","shape":"value","num":"i32","out":false},{"name":"signed","shape":"value","num":"bool","out":false},{"name":"middle","shape":"value","num":"i32","out":false},{"name":"low","shape":"value","num":"i32","out":false},{"name":"high","shape":"value","num":"i32","out":false},{"name":"best","shape":"grid","num":"u8","out":true}],"returns":["i32","i32"]},"move":{"params":[{"name":"best","shape":"list","num":"u8","out":false},{"name":"down","shape":"value","num":"i32","out":false},{"name":"to","shape":"list","num":"u8","out":true}],"returns":[]},"rank8":{"params":[{"name":"now","shape":"grid","num":"u8","out":false},{"name":"of","shape":"list","num":"u16","out":false},{"name":"radial","shape":"list","num":"i32","out":false},{"name":"from","shape":"value","num":"i32","out":false},{"name":"to","shape":"value","num":"i32","out":false},{"name":"shift","shape":"value","num":"i32","out":false},{"name":"best","shape":"grid","num":"u16","out":true}],"returns":[]},"rank16":{"params":[{"name":"now","shape":"grid","num":"u16","out":false},{"name":"of","shape":"list","num":"u16","out":false},{"name":"radial","shape":"list","num":"i32","out":false},{"name":"from","shape":"value","num":"i32","out":false},{"name":"to","shape":"value","num":"i32","out":false},{"name":"shift","shape":"value","num":"i32","out":false},{"name":"best","shape":"grid","num":"u16","out":true}],"returns":[]},"ends":{"params":[{"name":"best","shape":"grid","num":"u16","out":false}],"returns":["i32","i32","i32","i32"]},"write8":{"params":[{"name":"best","shape":"list","num":"u16","out":false},{"name":"levels","shape":"list","num":"u8","out":false},{"name":"to","shape":"list","num":"u8","out":true}],"returns":[]},"write16":{"params":[{"name":"best","shape":"list","num":"u16","out":false},{"name":"levels","shape":"list","num":"u16","out":false},{"name":"to","shape":"list","num":"u16","out":true}],"returns":[]}},
  messages: [],
  wasm: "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GBwAAAAAAAAAAP1bAAAAIAlBCGohCSADIAlrQQhPDQALCwsgCSADSARAIAMgCWv9ESJX/QwAAAAAAQAAAAIAAAADAAAA/TshSyBX/QwEAAAABQAAAAYAAAAHAAAA/TshTCAAIAlqIRUgFf0CAAAhTSBN/akBIU4gTf2qASFPIAIgCWohFiAW/QIAACFQIAb9ESFRIE4gUf0/IVIgTyBR/T8hUyAH/REhVCAWIRcgF/0CAAAhVSAWIRggGCBQ/akBIE79DAAAAAAAAAAAAAAAAAAAAAAgTiBU/T39DAAAAAAAAAAAAAAAAAAAAAAgUv1S/VL9uAH9DP8AAAD/AAAA/wAAAP8AAAD9TiBV/akBIEv9UiBQ/aoBIE/9DAAAAAAAAAAAAAAAAAAAAAAgTyBU/T39DAAAAAAAAAAAAAAAAAAAAAAgU/1S/VL9uAH9DP8AAAD/AAAA/wAAAP8AAAD9TiBV/aoBIEz9Uv0NAAQIDBAUGBwAAAAAAAAAAP1bAAAACwsLuQUCDX8Te0H/////ByECQQAhA0EAIQRBACABSARA/Qz///9/////f////3////9/IQ/9DP///3////9/////f////38hEP0MAAAAgAAAAIAAAACAAAAAgCER/QwAAACAAAAAgAAAAIAAAACAIRIgASAEa0EITwRAAkADQCAAIARqIQUgBf0CAAAhFSAV/akBIRYgFf2qASEX/Qz///9/////f////3////9/IBYgFv0MAAAAAAAAAAAAAAAAAAAAAP03/VIhGP0M////f////3////9/////fyAXIBf9DAAAAAAAAAAAAAAAAAAAAAD9N/1SIRkgDyAY/bYBIQ8gECAZ/bYBIRAgESAW/bgBIREgEiAX/bgBIRIgBEEIaiEEIAEgBGtBCE8NAAsLCyAEIAFIBEAgASAEa/0RIiH9DAAAAAABAAAAAgAAAAMAAAD9OyEaICH9DAQAAAAFAAAABgAAAAcAAAD9OyEbIAAgBGohBiAG/QIAACEcIBz9qQEhHSAc/aoBIR79DP///3////9/////f////38gHSAd/QwAAAAAAAAAAAAAAAAAAAAA/Tf9UiEf/Qz///9/////f////3////9/IB4gHv0MAAAAAAAAAAAAAAAAAAAAAP03/VIhICAPIB/9tgEgDyAa/VIhDyAQICD9tgEgECAb/VIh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HiAgIB5BAf2sASAgQQH9rAH9O/1S/Qz//wAA//8AAP//AAD//wAA/U4gDP0EAAAgF/1SIB8gISAfQQH9rAEgIUEB/awB/Tv9Uv0M//8AAP//AAD//wAA//8AAP1OIAz9BAAIIBj9Uv0NAAEEBQgJDA0QERQVGBkcHf0LAAALCwvsAQENfyAHIAlqIREgCCAJaiESIBEgEk0hEyASIAJNIRQgByAITSEVIAggDE0hFiASIBFrIRcgCCAHayEYIAdBAXQhGUEAIQ1BACALSARAA0AgDSAGSUUEQEG8fSQBAAsgBSANQQJ0aigAACEOIA5BAE4EQCAKIA0gDGxBAXRqIQ8gDiABSUUEQEGwfSQBAAsgACAOIAJsaiEQIBNFBEBBrH0kAQALIBRFBEBBrH0kAQALIBVFBEBBrH0kAQALIBZFBEBBrH0kAQALIBAgEWogFyADIAQgDyAZaiAYEAQLIA1BAWoiDSALSA0ACwsL9gEBDn8gByAJaiERIAggCWohEiARIBJNIRMgEiACTSEUIAcgCE0hFSAIIAxNIRYgEiARayEXIAggB2shGCARQQF0IRkgB0EBdCEaQQAhDUEAIAtIBEADQCANIAZJRQRAQZB9JAEACyAFIA1BAnRqKAAAIQ4gDkEATgRAIAogDSAMbEEBdGohDyAOIAFJRQRAQYR9JAEACyAAIA4gAmxBAXRqIRAgE0UEQEGAfSQBAAsgFEUEQEGAfSQBAAsgFUUEQEGAfSQBAAsgFkUEQEGAfSQBAAsgECAZaiAXIAMgBCAPIBpqIBgQBQsgDUEBaiINIAtIDQALCwvVDAIPfyt7Qf////8HIQJBACEDQf////8HIQRBACEFQQAhBkEAIAFIBED9DP///3////9/////f////38hEf0M////f////3////9/////fyES/QwAAACAAAAAgAAAAIAAAACAIRP9DAAAAIAAAACAAAAAgAAAAIAhFP0M////f////3////9/////fyEV/Qz///9/////f////3////9/IRb9DAAAAIAAAACAAAAAgAAAAIAhF/0MAAAAgAAAAIAAAACAAAAAgCEYIAEgBmtBCE8EQAJAA0AgACAGQQF0aiEHIAf9BAAAIR0gB/0EAAghHiAd/QwBAAAAAQAAAAEAAAABAAAA/U79DAAAAAAAAAAAAAAAAAAAAAD9OCEfIB79DAEAAAABAAAAAQAAAAEAAAD9Tv0MAAAAAAAAAAAAAAAAAAAAAP04ISAgHf0MAAAAAAAAAAAAAAAAAAAAAP03ISEgHv0MAAAAAAAAAAAAAAAAAAAAAP03ISL9DP///3////9/////f////38gHf0M/////////////////////yAfICH9Uv1SISP9DP///3////9/////f////38gHv0M/////////////////////yAgICL9Uv1SISQgESAj/bYBIREgEiAk/bYBIRL9DAAAAAAAAAAAAAAAAAAAAAAgHSAf/VIhJf0MAAAAAAAAAAAAAAAAAAAAACAeICD9UiEmIBMgJf24ASETIBQgJv24ASEUIB39DP///3////9/////f////38gH/1SIScgHv0M////f////3////9/////fyAg/VIhKCAVICf9tgEhFSAWICj9tgEhFiAd/QwAAAAAAAAAAAAAAAAAAAAAIB/9UiEpIB79DAAAAAAAAAAAAAAAAAAAAAAgIP1SISogFyAp/bgBIRcgGCAq/bgBIRggBkEIaiEGIAEgBmtBCE8NAAsLCyAGIAFIBEAgASAGa/0RIjv9DAAAAAABAAAAAgAAAAMAAAD9OyErIDv9DAQAAAAFAAAABgAAAAcAAAD9OyEsIAAgBkEBdGohCCAI/QQAACEtIAj9BAAIIS4gLf0MAQAAAAEAAAABAAAAAQAAAP1O/QwAAAAAAAAAAAAAAAAAAAAA/TghLyAu/QwBAAAAAQAAAAEAAAABAAAA/U79DAAAAAAAAAAAAAAAAAAAAAD9OCEwIC39DAAAAAAAAAAAAAAAAAAAAAD9NyExIC79DAAAAAAAAAAAAAAAAAAAAAD9NyEy/Qz///9/////f////3////9/IC39DP////////////////////8gLyAx/VL9UiEz/Qz///9/////f////3////9/IC79DP////////////////////8gMCAy/VL9UiE0IBEgM/22ASARICv9UiERIBIgNP22ASASICz9UiES/QwAAAAAAAAAAAAAAAAAAAAAIC0gL/1SITX9DAAAAAAAAAAAAAAAAAAAAAAgLiAw/VIhNiATIDX9uAEgEyAr/VIhEyAUIDb9uAEgFCAs/VIhFCAt/Qz///9/////f////3////9/IC/9UiE3IC79DP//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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {  }
    reset$();
    function stronger(now, now_length, best, best_length, signed, middle, low, high) {
      let i = 0, l = 0, b = 0, i$1 = 0, l$1 = 0;
      if (signed) {
        if (!((0 >= best_length) || ((best_length - 1) < now_length))) throw $stop("place", 12);
        for (i = 0; i < best_length; i++) {
          l = now[i];
          b = best[i];
          if ((((l >= low) ? (l <= high) : false) ? ((b === 0) ? true : ((Math.abs((Math.imul(l, 2) - middle | 0)) | 0) > (Math.abs((Math.imul(b, 2) - middle | 0)) | 0))) : false)) {
            best[i] = (l & 255);
          }
        }
        return;
      }
      if (!((0 >= best_length) || ((best_length - 1) < now_length))) throw $stop("place", 19);
      for (i$1 = 0; i$1 < best_length; i$1++) {
        l$1 = now[i$1];
        best[i$1] = (Math.max(best[i$1], (((l$1 >= low) ? (l$1 <= high) : false) ? l$1 : 0)) & 255);
      }
    }
    function reach(best, best_length) {
      let lowest = 0, highest = 0, i = 0, b = 0;
      lowest = 2147483647;
      highest = 0;
      for (i = 0; i < best_length; i++) {
        b = best[i];
        lowest = Math.min(((b === 0) ? 2147483647 : b), lowest);
        highest = Math.max(b, highest);
      }
      return [lowest, highest];
    }
    function add(now, now_rows, now_cols, radial, radial_length, from, to, shift, signed, middle, low, high, best, best_rows, best_cols) {
      let lowest = 0, highest = 0, r = 0, q = 0, from$1 = 0, to$2 = 0, reach$1 = 0, reach$2 = 0, still = false, still$1 = false, still$2 = false, still$3 = false, still$4 = 0, still$5 = 0, mine_at = 0, theirs_at = 0;
      lowest = 2147483647;
      highest = 0;
      from$1 = (from + shift | 0);
      to$2 = (to + shift | 0);
      still = ((from$1 >>> 0) <= (to$2 >>> 0));
      still$1 = ((to$2 >>> 0) <= (now_cols >>> 0));
      still$2 = ((from >>> 0) <= (to >>> 0));
      still$3 = ((to >>> 0) <= (best_cols >>> 0));
      still$4 = (to$2 - from$1 | 0);
      still$5 = (to - from | 0);
      for (r = 0; r < best_rows; r += 1) {
        if (!(r >>> 0 < radial_length)) throw $stop("place", 40);
        q = radial[r];
        mine_at = Math.imul(r, best_cols);
        if ((q >= 0)) {
          if (!(q >>> 0 < now_rows)) throw $stop("place", 43);
          theirs_at = Math.imul(q, now_cols);
          if (!still) throw $stop("place", 44);
          if (!still$1) throw $stop("place", 44);
          if (!still$2) throw $stop("place", 44);
          if (!still$3) throw $stop("place", 44);
          stronger(now.subarray((theirs_at + from$1 | 0)), still$4, best.subarray((mine_at + from | 0)), still$5, signed, middle, low, high);
        }
        [reach$1, reach$2] = reach(best.subarray(mine_at), best_cols);
        lowest = Math.min(lowest, reach$1);
        highest = Math.max(highest, reach$2);
      }
      return [lowest, highest];
    }
    function move(best, best_length, down, to, to_length) {
      let i = 0, b = 0;
      if (!((0 >= to_length) || ((to_length - 1) < best_length))) throw $stop("place", 56);
      for (i = 0; i < to_length; i++) {
        b = best[i];
        to[i] = (((b === 0) ? 0 : (b - down | 0)) & 255);
      }
    }
    function stronger8(now, now_length, of$, of_length, best, best_length) {
      let i = 0, n = 0, b = 0, once = 0;
      if (!((0 >= best_length) || ((best_length - 1) < now_length))) throw $stop("place", 65);
      for (i = 0; i < best_length; i++) {
        once = now[i];
        if (!(once >>> 0 < of_length)) throw $stop("place", 65);
        n = of$[once];
        b = best[i];
        best[i] = ((((n >> 1) > (b >> 1)) ? n : b) & 65535);
      }
    }
    function stronger16(now, now_length, of$, of_length, best, best_length) {
      let i = 0, n = 0, b = 0, once = 0;
      if (!((0 >= best_length) || ((best_length - 1) < now_length))) throw $stop("place", 73);
      for (i = 0; i < best_length; i++) {
        once = now[i];
        if (!(once >>> 0 < of_length)) throw $stop("place", 73);
        n = of$[once];
        b = best[i];
        best[i] = ((((n >> 1) > (b >> 1)) ? n : b) & 65535);
      }
    }
    function rank8(now, now_rows, now_cols, of$, of_length, radial, radial_length, from, to, shift, best, best_rows, best_cols) {
      let r = 0, q = 0, from$1 = 0, to$2 = 0, still = false, still$1 = false, still$2 = false, still$3 = false, still$4 = 0, still$5 = 0, mine_at = 0, theirs_at = 0, still$6 = null;
      from$1 = (from + shift | 0);
      to$2 = (to + shift | 0);
      still = ((from$1 >>> 0) <= (to$2 >>> 0));
      still$1 = ((to$2 >>> 0) <= (now_cols >>> 0));
      still$2 = ((from >>> 0) <= (to >>> 0));
      still$3 = ((to >>> 0) <= (best_cols >>> 0));
      still$4 = (to$2 - from$1 | 0);
      still$5 = (to - from | 0);
      still$6 = of$;
      for (r = 0; r < best_rows; r += 1) {
        if (!(r >>> 0 < radial_length)) throw $stop("place", 81);
        q = radial[r];
        if ((q >= 0)) {
          mine_at = Math.imul(r, best_cols);
          if (!(q >>> 0 < now_rows)) throw $stop("place", 84);
          theirs_at = Math.imul(q, now_cols);
          if (!still) throw $stop("place", 85);
          if (!still$1) throw $stop("place", 85);
          if (!still$2) throw $stop("place", 85);
          if (!still$3) throw $stop("place", 85);
          stronger8(now.subarray((theirs_at + from$1 | 0)), still$4, still$6, of_length, best.subarray((mine_at + from | 0)), still$5);
        }
      }
    }
    function rank16(now, now_rows, now_cols, of$, of_length, radial, radial_length, from, to, shift, best, best_rows, best_cols) {
      let r = 0, q = 0, from$1 = 0, to$2 = 0, still = false, still$1 = false, still$2 = false, still$3 = false, still$4 = 0, still$5 = 0, mine_at = 0, theirs_at = 0, still$6 = null;
      from$1 = (from + shift | 0);
      to$2 = (to + shift | 0);
      still = ((from$1 >>> 0) <= (to$2 >>> 0));
      still$1 = ((to$2 >>> 0) <= (now_cols >>> 0));
      still$2 = ((from >>> 0) <= (to >>> 0));
      still$3 = ((to >>> 0) <= (best_cols >>> 0));
      still$4 = (to$2 - from$1 | 0);
      still$5 = (to - from | 0);
      still$6 = of$;
      for (r = 0; r < best_rows; r += 1) {
        if (!(r >>> 0 < radial_length)) throw $stop("place", 92);
        q = radial[r];
        if ((q >= 0)) {
          mine_at = Math.imul(r, best_cols);
          if (!(q >>> 0 < now_rows)) throw $stop("place", 95);
          theirs_at = Math.imul(q, now_cols);
          if (!still) throw $stop("place", 96);
          if (!still$1) throw $stop("place", 96);
          if (!still$2) throw $stop("place", 96);
          if (!still$3) throw $stop("place", 96);
          stronger16(now.subarray((theirs_at + from$1 | 0)), still$4, still$6, of_length, best.subarray((mine_at + from | 0)), still$5);
        }
      }
    }
    function endsOf(best, best_length) {
      let a = 0, b = 0, c = 0, d = 0, i = 0, n = 0, odd = false;
      a = 2147483647;
      b = 0;
      c = 2147483647;
      d = 0;
      for (i = 0; i < best_length; i++) {
        n = best[i];
        odd = ((n & 1) !== 0);
        a = Math.min((((n === 0) ? true : odd) ? 2147483647 : n), a);
        b = Math.max((odd ? 0 : n), b);
        c = Math.min((odd ? n : 2147483647), c);
        d = Math.max((odd ? n : 0), d);
      }
      return [a, b, c, d];
    }
    function ends(best, best_rows, best_cols) {
      let a = 0, b = 0, c = 0, d = 0, r = 0, endsOf$1 = 0, endsOf$2 = 0, endsOf$3 = 0, endsOf$4 = 0;
      a = 2147483647;
      b = 0;
      c = 2147483647;
      d = 0;
      for (r = 0; r < best_rows; r += 1) {
        [endsOf$1, endsOf$2, endsOf$3, endsOf$4] = endsOf(best.subarray(Math.imul(r, best_cols)), best_cols);
        a = Math.min(a, endsOf$1);
        b = Math.max(b, endsOf$2);
        c = Math.min(c, endsOf$3);
        d = Math.max(d, endsOf$4);
      }
      return [a, b, c, d];
    }
    function write8(best, best_length, levels, levels_length, to, to_length) {
      let i = 0, once = 0;
      if (!((0 >= to_length) || ((to_length - 1) < best_length))) throw $stop("place", 136);
      for (i = 0; i < to_length; i++) {
        once = best[i];
        if (!(once >>> 0 < levels_length)) throw $stop("place", 136);
        to[i] = levels[once];
      }
    }
    function write16(best, best_length, levels, levels_length, to, to_length) {
      let i = 0, once = 0;
      if (!((0 >= to_length) || ((to_length - 1) < best_length))) throw $stop("place", 140);
      for (i = 0; i < to_length; i++) {
        once = best[i];
        if (!(once >>> 0 < levels_length)) throw $stop("place", 140);
        to[i] = levels[once];
      }
    }
    return { $reset: reset$, add: add, move: move, rank8: rank8, rank16: rank16, ends: ends, write8: write8, write16: write16 };
  },
});
