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
  wasm: "AGFzbQEAAAABIwRgA3x8fAF8YAV8fHx8fAF8YAx/f39/f39/f39/f38AYAAAAgEAAwUEAAECAwUGAQEBgIACBgwCfwFBgAgLfwFBAAsHMQUHJG1lbW9yeQIABCR0b3ADAAUkb29wcwMBBiRyZXNldAADC3Byb2JhYmlsaXR5AAIKsywELQBEAAAAAAAAAABEAAAAAAAA8D8gACABoSACIAGhoyAAIAJmGyAAIAFlGw8AC0YARAAAAAAAAAAAIAAgAaEgAiABoaNEAAAAAAAA8D8gBCAAoSAEIAOhoyAAIANlGyAAIAJjG0EBIAAgBGYgACABZRsbDwALuCsDHH8BfHx7QQAgC04gC7dEAAAAAAAA8D+hIAG3Y3JFBEBBtH8kAQALIAu3RAAAAAAAAPA/oSEoICggA7djIQ0gKCAFt2MhDiAoIAe3YyEPICggCbdjIRBBACEMQQAgC0gEQCALIAxrQQRPBEAgDUUhIiAD/REhLSAORSEjIAX9ESExIA9FISQgB/0RIUUgEEUhJSAJ/REhUQJAA0AgCiAMQQJ0IiZqIREgEf0MAADAfwAAwH8AAMB/AADAf/0LAAAgACAmaiESIBL9AAAAISsgKyAr/UEhLCAs/VNBAEcEQCAiBEAgLCAM/RH9DAAAAAABAAAAAgAAAAMAAAD9rgEgLf06/U/9U0EAR0VFBEBBsH8kAQALCyACICZqIRMgE/0AAAAhLiAuIC79QSEvICwgL/1OITAgMP1TQQBHBEAgIwRAIDAgDP0R/QwAAAAAAQAAAAIAAAADAAAA/a4BIDH9Ov1P/VNBAEdFRQRAQax/JAEACwsgBCAmaiEUIBT9AAAAITIgMiAy/UEhMyAwIDP9TiE0IDT9U0EARwRA/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/ICv9X/0MAAAAAAAAOUAAAAAAAAA5QP3xAf0MAAAAAAAAJEAAAAAAAAAkQP3zASAr/QwAAAxCAAAMQgAADEIAAAxC/UYijwH9xwH9UiAr/QwAAMhBAADIQQAAyEEAAMhB/UUikAH9xwH9UiE1/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/ICsgK/0NCAkKCwwNDg8AAQIDBAUGB/1f/QwAAAAAAAA5QAAAAAAAADlA/fEB/QwAAAAAAAAkQAAAAAAAACRA/fMBII8B/cgB/VIgkAH9yAH9UiE2IC79XyE3IC4gLv0NCAkKCwwNDg8AAQIDBAUGB/1fITggLv0MAAAAAAAAAAAAAAAAAAAAAP1FIpEB/ccBITkgkQH9yAEhOv0MAAAAAAAAAAAAAAAAAAAAACA3/QwAAAAAAAAAAAAAAAAAAAAA/fEB/QyamZmZmZnJP5qZmZmZmck//fMB/QwAAAAAAADwPwAAAAAAAPA//QxxPQrXo3DtP3E9CtejcO0/IDf98QH9DPBRuB6F67E/8FG4HoXrsT/98wEgN/0MMzMzMzMz6z8zMzMzMzPrP/1L/VIgN/0MmpmZmZmZyT+amZmZmZnJP/1J/VL9DP////////////////////8gN/0McT0K16Nw7T9xPQrXo3DtP/1MIDn9Uv1SITv9DAAAAAAAAAAAAAAAAAAAAAAgOP0MAAAAAAAAAAAAAAAAAAAAAP3xAf0MmpmZmZmZyT+amZmZmZnJP/3zAf0MAAAAAAAA8D8AAAAAAADwP/0McT0K16Nw7T9xPQrXo3DtPyA4/fEB/QzwUbgeheuxP/BRuB6F67E//fMBIDj9DDMzMzMzM+s/MzMzMzMz6z/9S/1SIDj9DJqZmZmZmck/mpmZmZmZyT/9Sf1S/Qz/////////////////////IDj9DHE9CtejcO0/cT0K16Nw7T/9TCA6/VL9UiE8IDL9DAAAYMAAAGDAAABgwAAAYMD9RSKSAf3HASE9IJIB/cgBIT79DAAAAAAAAAAAAAAAAAAAAAAgMv1fIpMB/QwAAAAAAAAMwAAAAAAAAAzA/fEB/QwAAAAAAAD4PwAAAAAAAPg//fMB/QwAAAAAAADwPwAAAAAAAPA//QwAAAAAAAAEQAAAAAAAAARAIJMB/fEBIDL9DAAAwD8AAMA/AADAPwAAwD/9RSKVAf3HAf1SIDL9DAAAAMAAAADAAAAAwAAAAMD9QyKWAf3HAf1S/Qz/////////////////////IDL9DAAAIEAAACBAAAAgQAAAIED9RiKXAf3HASA9/VL9UiE//QwAAAAAAAAAAAAAAAAAAAAAIDIgMv0NCAkKCwwNDg8AAQIDBAUGB/1fIpQB/QwAAAAAAAAMwAAAAAAAAAzA/fEB/QwAAAAAAAD4PwAAAAAAAPg//fMB/QwAAAAAAADwPwAAAAAAAPA//QwAAAAAAAAEQAAAAAAAAARAIJQB/fEBIJUB/cgB/VIglgH9yAH9Uv0M/////////////////////yCXAf3IASA+/VL9UiFAIDT9xwEhQSA0/cgBIUL9DDMzMzMzM9M/MzMzMzMz0z8gNf3yAf0MmpmZmZmZ2T+amZmZmZnZPyA7/fIB/fAB/QyamZmZmZnJP5qZmZmZmck/ID/98gH98AEhQ/0MMzMzMzMz0z8zMzMzMzPTPyA2/fIB/QyamZmZmZnZP5qZmZmZmdk/IDz98gH98AH9DJqZmZmZmck/mpmZmZmZyT8gQP3yAf3wASFEIEMgKSBB/VIhKSBEICogQv1SISogJARAIDQgDP0R/QwAAAAAAQAAAAIAAAADAAAA/a4BIEX9Ov1P/VNBAEdFRQRAQaR/JAEACwsgBiAmaiEVIBX9AAAAIUYgRiBG/UEhRyA0IEf9TiFIIEb9X/3sASFJIEYgRv0NCAkKCwwNDg8AAQIDBAUGB/1f/ewBIUr9DAAAAAAAAAAAAAAAAAAAAAD9DAAAAAAAAPA/AAAAAAAA8D8gSf0MAAAAAAAA4D8AAAAAAADgP/3xASBJ/QwAAAAAAAD4PwAAAAAAAPg//Uz9UiBJ/QwAAAAAAADgPwAAAAAAAOA//Uv9UiFL/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IEr9DAAAAAAAAOA/AAAAAAAA4D/98QEgSv0MAAAAAAAA+D8AAAAAAAD4P/1M/VIgSv0MAAAAAAAA4D8AAAAAAADgP/1L/VIhTCBI/ccBIU0gSP3IASFOICn9DLgehetRuK4/uB6F61G4rj8gS/3yAf3wASFPICr9DLgehetRuK4/uB6F61G4rj8gTP3yAf3wASFQIE8gKSBN/VIhKSBQICogTv1SISogJQRAIDQgDP0R/QwAAAAAAQAAAAIAAAADAAAA/a4BIFH9Ov1P/VNBAEdFRQRAQaB/JAEACwsgCCAmaiEWIBb9AAAAIVIgUiBS/UEhUyA0IFP9TiFU/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IFL9X/0MAAAAAAAAEEAAAAAAAAAQQP3xAf0MAAAAAAAA0D8AAAAAAADQP/3yASBS/QwAAABBAAAAQQAAAEEAAABB/UYimAH9xwH9UiBS/QwAAIBAAACAQAAAgEAAAIBA/UUimQH9xwH9UiFV/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IFIgUv0NCAkKCwwNDg8AAQIDBAUGB/1f/QwAAAAAAAAQQAAAAAAAABBA/fEB/QwAAAAAAADQPwAAAAAAANA//fIBIJgB/cgB/VIgmQH9yAH9UiFWIFT9xwEhVyBU/cgBIVggKf0MexSuR+F6pD97FK5H4XqkPyBV/fIB/fABIVkgKv0MexSuR+F6pD97FK5H4XqkPyBW/fIB/fABIVogWSApIFf9UiEpIFogKiBY/VIhKiARIRcgESEYIBj9DAAAAAAAAFlAAAAAAAAAWUAgKf3yAf1e/QwAAAAAAABZQAAAAAAAAFlAICr98gH9Xv0NAAECAwQFBgcQERITFBUWFyAX/QAAACA0/VL9CwAACwsLIAxBBGohDCALIAxrQQRPDQALCwsgDCALSARAIAsgDGv9Ef0MAAAAAAEAAAACAAAAAwAAAP07IVsgCiAMQQJ0IidqIRkgGSEaIBr9DAAAwH8AAMB/AADAfwAAwH8gGf0AAAAgW/1S/QsAACAAICdqIRsgG/0AAAAhXiBeIF79QSFfIFsgX/1OIWAgYP1TQQBHBEAgDUUEQCAD/REhYSBgIAz9Ef0MAAAAAAEAAAACAAAAAwAAAP2uASBh/Tr9T/1TQQBHRUUEQEGwfyQBAAsLIAIgJ2ohHCAc/QAAACFiIGIgYv1BIWMgYCBj/U4hZCBk/VNBAEcEQCAORQRAIAX9ESFlIGQgDP0R/QwAAAAAAQAAAAIAAAADAAAA/a4BIGX9Ov1P/VNBAEdFRQRAQax/JAEACwsgBCAnaiEdIB39AAAAIWYgZiBm/UEhZyBkIGf9TiFoIGj9U0EARwRA/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IF79X/0MAAAAAAAAOUAAAAAAAAA5QP3xAf0MAAAAAAAAJEAAAAAAAAAkQP3zASBe/QwAAAxCAAAMQgAADEIAAAxC/UYimgH9xwH9UiBe/QwAAMhBAADIQQAAyEEAAMhB/UUimwH9xwH9UiFp/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IF4gXv0NCAkKCwwNDg8AAQIDBAUGB/1f/QwAAAAAAAA5QAAAAAAAADlA/fEB/QwAAAAAAAAkQAAAAAAAACRA/fMBIJoB/cgB/VIgmwH9yAH9UiFqIGL9XyFrIGIgYv0NCAkKCwwNDg8AAQIDBAUGB/1fIWwgYv0MAAAAAAAAAAAAAAAAAAAAAP1FIpwB/ccBIW0gnAH9yAEhbv0MAAAAAAAAAAAAAAAAAAAAACBr/QwAAAAAAAAAAAAAAAAAAAAA/fEB/QyamZmZmZnJP5qZmZmZmck//fMB/QwAAAAAAADwPwAAAAAAAPA//QxxPQrXo3DtP3E9CtejcO0/IGv98QH9DPBRuB6F67E/8FG4HoXrsT/98wEga/0MMzMzMzMz6z8zMzMzMzPrP/1L/VIga/0MmpmZmZmZyT+amZmZmZnJP/1J/VL9DP////////////////////8ga/0McT0K16Nw7T9xPQrXo3DtP/1MIG39Uv1SIW/9DAAAAAAAAAAAAAAAAAAAAAAgbP0MAAAAAAAAAAAAAAAAAAAAAP3xAf0MmpmZmZmZyT+amZmZmZnJP/3zAf0MAAAAAAAA8D8AAAAAAADwP/0McT0K16Nw7T9xPQrXo3DtPyBs/fEB/QzwUbgeheuxP/BRuB6F67E//fMBIGz9DDMzMzMzM+s/MzMzMzMz6z/9S/1SIGz9DJqZmZmZmck/mpmZmZmZyT/9Sf1S/Qz/////////////////////IGz9DHE9CtejcO0/cT0K16Nw7T/9TCBu/VL9UiFwIGb9DAAAYMAAAGDAAABgwAAAYMD9RSKdAf3HASFxIJ0B/cgBIXL9DAAAAAAAAAAAAAAAAAAAAAAgZv1fIp4B/QwAAAAAAAAMwAAAAAAAAAzA/fEB/QwAAAAAAAD4PwAAAAAAAPg//fMB/QwAAAAAAADwPwAAAAAAAPA//QwAAAAAAAAEQAAAAAAAAARAIJ4B/fEBIGb9DAAAwD8AAMA/AADAPwAAwD/9RSKgAf3HAf1SIGb9DAAAAMAAAADAAAAAwAAAAMD9QyKhAf3HAf1S/Qz/////////////////////IGb9DAAAIEAAACBAAAAgQAAAIED9RiKiAf3HASBx/VL9UiFz/QwAAAAAAAAAAAAAAAAAAAAAIGYgZv0NCAkKCwwNDg8AAQIDBAUGB/1fIp8B/QwAAAAAAAAMwAAAAAAAAAzA/fEB/QwAAAAAAAD4PwAAAAAAAPg//fMB/QwAAAAAAADwPwAAAAAAAPA//QwAAAAAAAAEQAAAAAAAAARAIJ8B/fEBIKAB/cgB/VIgoQH9yAH9Uv0M/////////////////////yCiAf3IASBy/VL9UiF0IGj9xwEhdSBo/cgBIXb9DDMzMzMzM9M/MzMzMzMz0z8gaf3yAf0MmpmZmZmZ2T+amZmZmZnZPyBv/fIB/fAB/QyamZmZmZnJP5qZmZmZmck/IHP98gH98AEhd/0MMzMzMzMz0z8zMzMzMzPTPyBq/fIB/QyamZmZmZnZP5qZmZmZmdk/IHD98gH98AH9DJqZmZmZmck/mpmZmZmZyT8gdP3yAf3wASF4IHcgXCB1/VIhXCB4IF0gdv1SIV0gD0UEQCAH/REheSBoIAz9Ef0MAAAAAAEAAAACAAAAAwAAAP2uASB5/Tr9T/1TQQBHRUUEQEGkfyQBAAsLIAYgJ2ohHiAe/QAAACF6IHogev1BIXsgaCB7/U4hfCB6/V/97AEhfSB6IHr9DQgJCgsMDQ4PAAECAwQFBgf9X/3sASF+/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IH39DAAAAAAAAOA/AAAAAAAA4D/98QEgff0MAAAAAAAA+D8AAAAAAAD4P/1M/VIgff0MAAAAAAAA4D8AAAAAAADgP/1L/VIhf/0MAAAAAAAAAAAAAAAAAAAAAP0MAAAAAAAA8D8AAAAAAADwPyB+/QwAAAAAAADgPwAAAAAAAOA//fEBIH79DAAAAAAAAPg/AAAAAAAA+D/9TP1SIH79DAAAAAAAAOA/AAAAAAAA4D/9S/1SIYABIHz9xwEhgQEgfP3IASGCASBc/Qy4HoXrUbiuP7gehetRuK4/IH/98gH98AEhgwEgXf0MuB6F61G4rj+4HoXrUbiuPyCAAf3yAf3wASGEASCDASBcIIEB/VIhXCCEASBdIIIB/VIhXSAQRQRAIAn9ESGFASBoIAz9Ef0MAAAAAAEAAAACAAAAAwAAAP2uASCFAf06/U/9U0EAR0VFBEBBoH8kAQALCyAIICdqIR8gH/0AAAAhhgEghgEghgH9QSGHASBoIIcB/U4hiAH9DAAAAAAAAAAAAAAAAAAAAAD9DAAAAAAAAPA/AAAAAAAA8D8ghgH9X/0MAAAAAAAAEEAAAAAAAAAQQP3xAf0MAAAAAAAA0D8AAAAAAADQP/3yASCGAf0MAAAAQQAAAEEAAABBAAAAQf1GIqMB/ccB/VIghgH9DAAAgEAAAIBAAACAQAAAgED9RSKkAf3HAf1SIYkB/QwAAAAAAAAAAAAAAAAAAAAA/QwAAAAAAADwPwAAAAAAAPA/IIYBIIYB/Q0ICQoLDA0ODwABAgMEBQYH/V/9DAAAAAAAABBAAAAAAAAAEED98QH9DAAAAAAAANA/AAAAAAAA0D/98gEgowH9yAH9UiCkAf3IAf1SIYoBIIgB/ccBIYsBIIgB/cgBIYwBIFz9DHsUrkfheqQ/exSuR+F6pD8giQH98gH98AEhjQEgXf0MexSuR+F6pD97FK5H4XqkPyCKAf3yAf3wASGOASCNASBcIIsB/VIhXCCOASBdIIwB/VIhXSAZISAgGSEhICH9DAAAAAAAAFlAAAAAAAAAWUAgXP3yAf1e/QwAAAAAAABZQAAAAAAAAFlAIF398gH9Xv0NAAECAwQFBgcQERITFBUWFyAg/QAAACBo/VL9CwAACwsLCwsLAgAL",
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
      let i = 0, dbz = 0, c = 0, db = 0, ramp$1 = 0, trapezoid$1 = 0, trapezoid$2 = 0, p = 0, n = 0, ramp$2 = 0, w = 0, ramp$3 = 0, x$3 = 0, safe = false, safe$1 = false, safe$2 = false, safe$3 = false, once = 0, once$1 = 0, still = false, still$1 = false, still$2 = false, still$3 = false;
      if (!((0 >= to_length) || ((to_length - 1) < echo_length))) throw $stop("place", 19);
      once = (to_length - 1);
      safe = (once < cc_length);
      safe$1 = (once < zdr_length);
      safe$2 = (once < nrot_length);
      safe$3 = (once < spread_length);
      still = !safe;
      still$1 = !safe$1;
      still$2 = !safe$2;
      still$3 = !safe$3;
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
              once$1 = c;
              trapezoid$1 = (((c <= 0) ? true : (once$1 >= 0.92)) ? 0 : ((once$1 < 0.2) ? ((once$1 - 0) / 0.2) : ((once$1 <= 0.85) ? 1 : ((0.92 - once$1) / 0.07000000000000006))));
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
              to[i] = (100 * p);
            }
          }
        }
      }
    }
    return { $reset: reset$, probability: probability };
  },
});
