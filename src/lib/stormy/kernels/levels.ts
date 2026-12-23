// Made by `npm run stormy` from levels.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Levels {
  /**
   * Levels of 8 bits, for a `top` up to 255. `to` is new, so it's all 0 already.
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
  wasm: "AGFzbQEAAAABFgNgBHx8fH8Bf2AHf398fH9/fwBgAAACAQADBQQAAQECBQYBAQGAgAIGDAJ/AUGACAt/AUEACwc4BgckbWVtb3J5AgAEJHRvcAMABSRvb3BzAwEGJHJlc2V0AAMHZW5jb2RlOAABCGVuY29kZTE2AAIKuRMEZQEEfEQAAAAAAAAAQCAAIAGhIAKjIgacIgdEAAAAAAAA8D+gIAcgBiAHoUQAAAAAAADgP2YbIAamoCEEIAO3IQVEAAAAAAAAAEAgBSAEIAQgBWQbIAREAAAAAAAAAEBjG/wCDwALqAkDB38BfB57IAS3IQ5BACAGTiAGt0QAAAAAAADwP6EgAbdjckUEQEFQJAEAC0EAIQdBACAGSARAIAYgB2tBBE8EQCAC/RQhESAD/RQhEiAO/RQhGSAZIRoCQANAIAAgB0ECdGohCCAI/QAAACEPIA8gD/1BIRAgEP1TQQBHBEAgD/1fIBH98QEgEv3zASETIBP9dSEUIA8gD/0NCAkKCwwNDg8AAQIDBAUGB/1fIBH98QEgEv3zASEVIBX9dSEW/QwAAAAAAAAAQAAAAAAAAABAIBQgEyAU/fEB/QwAAAAAAADgPwAAAAAAAOA//Uz9DAAAAAAAAPA/AAAAAAAA8D/9Tv3wASAT/Qz/////////f/////////9//VL98AEhF/0MAAAAAAAAAEAAAAAAAAAAQCAWIBUgFv3xAf0MAAAAAAAA4D8AAAAAAADgP/1M/QwAAAAAAADwPwAAAAAAAPA//U798AEgFf0M/////////3//////////f/1S/fABIRj9DAAAAAAAAABAAAAAAAAAAEAgGiAXIBcgGf1K/VIgF/0MAAAAAAAAAEAAAAAAAAAAQP1J/VL9/AH9DAAAAAAAAABAAAAAAAAAAEAgGiAYIBggGf1K/VIgGP0MAAAAAAAAAEAAAAAAAAAAQP1J/VL9/AH9DQABAgMEBQYHEBESExQVFhchGyAFIAdqIQkgCSEKIAogG/0M/wAAAP8AAAD/AAAA/wAAAP1OIAn9XAAA/YkB/akBIBD9UiIrICv9DQAECAwQFBgcAAAAAAAAAAD9WgAAAAsgB0EEaiEHIAYgB2tBBE8NAAsLCyAHIAZIBEAgBiAHa/0R/QwAAAAAAQAAAAIAAAADAAAA/TshHCAAIAdBAnRqIQsgC/0AAAAhHSAdIB39QSEeIBwgHv1OIR8gH/1TQQBHBEAgAv0UISAgA/0UISEgHf1fICD98QEgIf3zASEiICL9dSEjIB0gHf0NCAkKCwwNDg8AAQIDBAUGB/1fICD98QEgIf3zASEkICT9dSEl/QwAAAAAAAAAQAAAAAAAAABAICMgIiAj/fEB/QwAAAAAAADgPwAAAAAAAOA//Uz9DAAAAAAAAPA/AAAAAAAA8D/9Tv3wASAi/Qz/////////f/////////9//VL98AEhJv0MAAAAAAAAAEAAAAAAAAAAQCAlICQgJf3xAf0MAAAAAAAA4D8AAAAAAADgP/1M/QwAAAAAAADwPwAAAAAAAPA//U798AEgJP0M/////////3//////////f/1S/fABIScgDv0UISggKCEp/QwAAAAAAAAAQAAAAAAAAABAICkgJiAmICj9Sv1SICb9DAAAAAAAAABAAAAAAAAAAED9Sf1S/fwB/QwAAAAAAAAAQAAAAAAAAABAICkgJyAnICj9Sv1SICf9DAAAAAAAAABAAAAAAAAAAED9Sf1S/fwB/Q0AAQIDBAUGBxAREhMUFRYXISogBSAHaiEMIAwhDSANICr9DP8AAAD/AAAA/wAAAP8AAAD9TiAM/VwAAP2JAf2pASAf/VIiLCAs/Q0ABAgMEBQYHAAAAAAAAAAA/VoAAAALCwsLowkDB38BfB57IAS3IQ5BACAGTiAGt0QAAAAAAADwP6EgAbdjckUEQEGwfyQBAAtBACEHQQAgBkgEQCAGIAdrQQRPBEAgAv0UIREgA/0UIRIgDv0UIRkgGSEaAkADQCAAIAdBAnRqIQggCP0AAAAhDyAPIA/9QSEQIBD9U0EARwRAIA/9XyAR/fEBIBL98wEhEyAT/XUhFCAPIA/9DQgJCgsMDQ4PAAECAwQFBgf9XyAR/fEBIBL98wEhFSAV/XUhFv0MAAAAAAAAAEAAAAAAAAAAQCAUIBMgFP3xAf0MAAAAAAAA4D8AAAAAAADgP/1M/QwAAAAAAADwPwAAAAAAAPA//U798AEgE/0M/////////3//////////f/1S/fABIRf9DAAAAAAAAABAAAAAAAAAAEAgFiAVIBb98QH9DAAAAAAAAOA/AAAAAAAA4D/9TP0MAAAAAAAA8D8AAAAAAADwP/1O/fABIBX9DP////////9//////////3/9Uv3wASEY/QwAAAAAAAAAQAAAAAAAAABAIBogFyAXIBn9Sv1SIBf9DAAAAAAAAABAAAAAAAAAAED9Sf1S/fwB/QwAAAAAAAAAQAAAAAAAAABAIBogGCAYIBn9Sv1SIBj9DAAAAAAAAABAAAAAAAAAAED9Sf1S/fwB/Q0AAQIDBAUGBxAREhMUFRYXIRsgBSAHQQF0aiEJIAkhCiAKIBv9DP//AAD//wAA//8AAP//AAD9TiAJ/QQAACAQ/VIiKyAr/Q0AAQQFCAkMDRARFBUYGRwd/VsAAAALIAdBBGohByAGIAdrQQRPDQALCwsgByAGSARAIAYgB2v9Ef0MAAAAAAEAAAACAAAAAwAAAP07IRwgACAHQQJ0aiELIAv9AAAAIR0gHSAd/UEhHiAcIB79TiEfIB/9U0EARwRAIAL9FCEgIAP9FCEhIB39XyAg/fEBICH98wEhIiAi/XUhIyAdIB39DQgJCgsMDQ4PAAECAwQFBgf9XyAg/fEBICH98wEhJCAk/XUhJf0MAAAAAAAAAEAAAAAAAAAAQCAjICIgI/3xAf0MAAAAAAAA4D8AAAAAAADgP/1M/QwAAAAAAADwPwAAAAAAAPA//U798AEgIv0M/////////3//////////f/1S/fABISb9DAAAAAAAAABAAAAAAAAAAEAgJSAkICX98QH9DAAAAAAAAOA/AAAAAAAA4D/9TP0MAAAAAAAA8D8AAAAAAADwP/1O/fABICT9DP////////9//////////3/9Uv3wASEnIA79FCEoICghKf0MAAAAAAAAAEAAAAAAAAAAQCApICYgJiAo/Ur9UiAm/QwAAAAAAAAAQAAAAAAAAABA/Un9Uv38Af0MAAAAAAAAAEAAAAAAAAAAQCApICcgJyAo/Ur9UiAn/QwAAAAAAAAAQAAAAAAAAABA/Un9Uv38Af0NAAECAwQFBgcQERITFBUWFyEqIAUgB0EBdGohDCAMIQ0gDSAq/Qz//wAA//8AAP//AAD//wAA/U4gDP0EAAAgH/1SIiwgLP0NAAEEBQgJDA0QERQVGBkcHf1bAAAACwsLCwIACw==",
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
      let i = 0, v = 0, level$1 = 0, l = 0, still = 0;
      still = top;
      if (!((0 >= to_length) || ((to_length - 1) < values_length))) throw $stop("place", 12);
      for (i = 0; i < to_length; i++) {
        v = values[i];
        if ((v === v)) {
          l = (2 + Math.round(((v - low) / step)));
          level$1 = $i32(((l < 2) ? 2 : ((l > still) ? still : l)));
          to[i] = (level$1 & 255);
        }
      }
    }
    function encode16(values, values_length, low, step, top, to, to_length) {
      let i = 0, v = 0, level$1 = 0, l = 0, still = 0;
      still = top;
      if (!((0 >= to_length) || ((to_length - 1) < values_length))) throw $stop("place", 20);
      for (i = 0; i < to_length; i++) {
        v = values[i];
        if ((v === v)) {
          l = (2 + Math.round(((v - low) / step)));
          level$1 = $i32(((l < 2) ? 2 : ((l > still) ? still : l)));
          to[i] = (level$1 & 65535);
        }
      }
    }
    return { $reset: reset$, encode8: encode8, encode16: encode16 };
  },
});
