// Made by `npm run stormy` from frames.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface Frames {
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
  shapes: {"frame":{"params":[{"name":"from","shape":"grid","num":"u32","out":false},{"name":"xs","shape":"list","num":"f32","out":true},{"name":"ys","shape":"list","num":"f32","out":true},{"name":"u","shape":"grid","num":"f32","out":false},{"name":"v","shape":"grid","num":"f32","out":false},{"name":"block","shape":"value","num":"f64","out":false},{"name":"left","shape":"value","num":"f64","out":false},{"name":"top","shape":"value","num":"f64","out":false},{"name":"part","shape":"value","num":"f64","out":false},{"name":"fade","shape":"value","num":"f64","out":false},{"name":"to","shape":"list","num":"u32","out":true}],"returns":[]}},
  messages: [],
  wasm: "AGFzbQEAAAABawdgEX9/f39/f3x8fH9/f39/f39/AGARf39/f39/f39/f39/f39/f3wAYBN/f39/f39/f39/f39/f39/f398AGAKf39/f39/f3x/fwBgFH9/f39/f39/f39/f398fHx8fH9/AGABfwF/YAAAAgEAAwgHAAECAwQFBgUGAQEBgIACBgwCfwFBgAgLfwFBAAsHKwUHJG1lbW9yeQIABCR0b3ADAAUkb29wcwMBBiRyZXNldAAGBWZyYW1lAAQKqC4H+AkDFn8CfBd7IARBf2q3IScgBUF/archKEEAIAFOIRIgEiABt0QAAAAAAADwP6EgA7djckUEQEFEJAEACyASIAG3RAAAAAAAAPA/oSAKt2NyRQRAQUAkAQALIBIgAbdEAAAAAAAA8D+hIAy3Y3JFBEBBvH8kAQALIBIgAbdEAAAAAAAA8D+hIA63Y3JFBEBBuH8kAQALIBIgAbdEAAAAAAAA8D+hIBC3Y3JFBEBBtH8kAQALQQAhEUEAIAFIBEAgASARa0EETwRAICf9FCEpIAf9FCEqIAb9FCErICj9FCEuIAj9FCEvICshMAJAA0AgACARQQJ0IiNqIRP9DAAAAAAAAAAAAAAAAAAAAAAgKSAT/V0AAP1fICr98QEgK/3zAf0MAAAAAAAA4D8AAAAAAADgP/3xAf30Af31ASEs/QwAAAAAAAAAAAAAAAAAAAAAICkgE/1dAAj9XyAq/fEBICv98wH9DAAAAAAAAOA/AAAAAAAA4D/98QH99AH99QEhLSACICNqIRT9DAAAAAAAAAAAAAAAAAAAAAAgLiAU/V0AAP1fIC/98QEgMP3zAf0MAAAAAAAA4D8AAAAAAADgP/3xAf30Af31ASEx/QwAAAAAAAAAAAAAAAAAAAAAIC4gFP1dAAj9XyAv/fEBIDD98wH9DAAAAAAAAOA/AAAAAAAA4D/98QH99AH99QEhMiAJIBFBA3QiJGohFSAVICz9CwAAIBUgLf0LABAgCyAkaiEWIBYgMf0LAAAgFiAy/QsAECANICNqIRcgFyAs/XX9/AEgLf11/fwB/Q0AAQIDBAUGBxAREhMUFRYX/QsAACAPICNqIRggGCAx/XX9/AEgMv11/fwB/Q0AAQIDBAUGBxAREhMUFRYX/QsAACARQQRqIREgASARa0EETw0ACwsLIBEgAUgEQCABIBFr/RH9DAAAAAABAAAAAgAAAAMAAAD9OyEzICf9FCE0IAAgEUECdCIlaiEZIAf9FCE1IAb9FCE2/QwAAAAAAAAAAAAAAAAAAAAAIDQgGf1dAAD9XyA1/fEBIDb98wH9DAAAAAAAAOA/AAAAAAAA4D/98QH99AH99QEhN/0MAAAAAAAAAAAAAAAAAAAAACA0IBn9XQAI/V8gNf3xASA2/fMB/QwAAAAAAADgPwAAAAAAAOA//fEB/fQB/fUBITggKP0UITkgAiAlaiEaIAj9FCE6IDYhO/0MAAAAAAAAAAAAAAAAAAAAACA5IBr9XQAA/V8gOv3xASA7/fMB/QwAAAAAAADgPwAAAAAAAOA//fEB/fQB/fUBITz9DAAAAAAAAAAAAAAAAAAAAAAgOSAa/V0ACP1fIDr98QEgO/3zAf0MAAAAAAAA4D8AAAAAAADgP/3xAf30Af31ASE9IAkgEUEDdCImaiEbIBshHCAcIDcgG/0AAAAgM/3HASI+/VL9CwAAIBwgOCAb/QAAECAz/cgBIj/9Uv0LABAgCyAmaiEdIB0hHiAeIDwgHf0AAAAgPv1S/QsAACAeID0gHf0AABAgP/1S/QsAECANICVqIR8gHyEgICAgN/11/fwBIDj9df38Af0NAAECAwQFBgcQERITFBUWFyAf/QAAACAz/VL9CwAAIA8gJWohISAhISIgIiA8/XX9/AEgPf11/fwB/Q0AAQIDBAUGBxAREhMUFRYXICH9AAAAIDP9Uv0LAAALCwuGDgQifwh9Cnw5eyAKQX9qIjEgDkEBaiIyIDEgMkgbIREgCUF/aiIxIA9BAWoiMiAxIDJIGyESIA8gCUlFBEBBlH8kAQALIA4gCklFBEBBlH8kAQALIA8gCmwhFCAIIBRBAnRqIicgDkECdCIoaioAACEzIBEgCklFBEBBkH8kAQALICcgEUECdCIqaioAACE0IBIgCUlFBEBBjH8kAQALIBIgCmwhFSAIIBVBAnRqIikgKGoqAAAhNSApICpqKgAAITYgDyAMSUUEQEGEfyQBAAsgDiANSUUEQEGEfyQBAAsgDyANbCEWIAsgFkECdGoiKyAoaioAACE3IBEgDUlFBEBBgH8kAQALICsgKmoqAAAhOCASIAxJRQRAQfx+JAEACyASIA1sIRcgCyAXQQJ0aiIsIChqKgAAITkgLCAqaioAACE6IA63ITsgD7chPCAzuyE9IDS7IT4gNbshPyA2uyFAIDe7IUEgOLshQiA5uyFDIDq7IURBACABTiEYIBggAbdEAAAAAAAA8D+hIAW3Y3JFBEBB8H4kAQALIBggAbdEAAAAAAAA8D+hIAe3Y3JFBEBB7H4kAQALIBggAbdEAAAAAAAA8D+hIAO3Y3JFBEBB1H4kAQALQQAhE0EAIAFIBEAgASATa0EETwRAIDv9FCFFIDz9FCFIID39FCFXID79FCFYID/9FCFZIED9FCFaIBD9FCFbIEH9FCFcIEL9FCFdIEP9FCFeIET9FCFfIFshYAJAA0AgBCATQQN0Ii1qIRkgGf0AAAAgRf3xASFGIBn9AAAQIEX98QEhRyAGIC1qIRogGv0AAAAgSP3xASFJIBr9AAAQIEj98QEhSv0MAAAAAAAA8D8AAAAAAADwPyBG/fEBIUv9DAAAAAAAAPA/AAAAAAAA8D8gR/3xASFM/QwAAAAAAADwPwAAAAAAAPA/IEn98QEhTf0MAAAAAAAA8D8AAAAAAADwPyBK/fEBIU4gSyBN/fIBIU8gTCBO/fIBIVAgRiBN/fIBIVEgRyBO/fIBIVIgSyBJ/fIBIVMgTCBK/fIBIVQgRiBJ/fIBIVUgRyBK/fIBIVYgACATQQJ0Ii5qIRsgGyEcIBwgG/1dAAD9XyBXIE/98gEgWCBR/fIB/fABIFkgU/3yAf3wASBaIFX98gH98AEgW/3yAf3xAf1eIBv9XQAI/V8gVyBQ/fIBIFggUv3yAf3wASBZIFT98gH98AEgWiBW/fIB/fABIFv98gH98QH9Xv0NAAECAwQFBgcQERITFBUWF/0LAAAgAiAuaiEdIB0hHiAeIB39XQAA/V8gXCBP/fIBIF0gUf3yAf3wASBeIFP98gH98AEgXyBV/fIB/fABIGD98gH98QH9XiAd/V0ACP1fIFwgUP3yASBdIFL98gH98AEgXiBU/fIB/fABIF8gVv3yAf3wASBg/fIB/fEB/V79DQABAgMEBQYHEBESExQVFhf9CwAAIBNBBGohEyABIBNrQQRPDQALCwsgEyABSARAIAEgE2v9Ef0MAAAAAAEAAAACAAAAAwAAAP07IWEgBCATQQN0Ii9qIR8gO/0UIWIgH/0AAAAgYv3xASFjIB/9AAAQIGL98QEhZCAGIC9qISAgPP0UIWUgIP0AAAAgZf3xASFmICD9AAAQIGX98QEhZ/0MAAAAAAAA8D8AAAAAAADwPyBj/fEBIWj9DAAAAAAAAPA/AAAAAAAA8D8gZP3xASFp/QwAAAAAAADwPwAAAAAAAPA/IGb98QEhav0MAAAAAAAA8D8AAAAAAADwPyBn/fEBIWsgaCBq/fIBIWwgaSBr/fIBIW0gYyBq/fIBIW4gZCBr/fIBIW8gaCBm/fIBIXAgaSBn/fIBIXEgYyBm/fIBIXIgZCBn/fIBIXMgACATQQJ0IjBqISEgPf0UIXQgPv0UIXUgP/0UIXYgQP0UIXcgEP0UIXggISEiICEhIyAjICH9XQAA/V8gdCBs/fIBIHUgbv3yAf3wASB2IHD98gH98AEgdyBy/fIB/fABIHj98gH98QH9XiAh/V0ACP1fIHQgbf3yASB1IG/98gH98AEgdiBx/fIB/fABIHcgc/3yAf3wASB4/fIB/fEB/V79DQABAgMEBQYHEBESExQVFhcgIv0AAAAgYf1S/QsAACACIDBqISQgQf0UIXkgQv0UIXogQ/0UIXsgRP0UIXwgeCF9ICQhJSAkISYgJiAk/V0AAP1fIHkgbP3yASB6IG798gH98AEgeyBw/fIB/fABIHwgcv3yAf3wASB9/fIB/fEB/V4gJP1dAAj9XyB5IG398gEgeiBv/fIB/fABIHsgcf3yAf3wASB8IHP98gH98AEgff3yAf3xAf1e/Q0AAQIDBAUGBxAREhMUFRYXICX9AAAAIGH9Uv0LAAALCwufAwEPf0EAIRMCQANAIBMgAU4EQAwCCyATIAlJRQRAQbR+JAEACyAIIBNBAnQiIGooAAAhFCATIAtJRQRAQbB+JAEACyAKICBqKAAAIRUgE0EBaiEWAkADQCAWIAFOBEAMAgsgFiAJSUUEQEGkfiQBAAsgCCAWQQJ0IiFqKAAAIBRHBEBBASEXBSAWIAtJRQRAQaR+JAEACyAKICFqKAAAIBVHIRcLIBcEQAwCCyAWQQFqIRYMAAsLIBMhGCAWIRkgGCAZTUUEQEGYfiQBAAsgGSABTUUEQEGYfiQBAAsgEyEaIBYhGyAaIBtNRQRAQZh+JAEACyAbIANNRQRAQZh+JAEACyATIRwgFiEdIBwgHU1FBEBBmH4kAQALIB0gBU1FBEBBmH4kAQALIBMhHiAWIR8gHiAfTUUEQEGYfiQBAAsgHyAHTUUEQEGYfiQBAAsgACAYQQJ0aiAZIBhrIAIgGkECdGogGyAaayAEIBxBA3RqIB0gHGsgBiAeQQN0aiAfIB5rIAwgDSAOIA8gECARIBQgFSASEAEgFiETDAALCwu6DwMPfwJ8N3sgArchGSABtyEaQQAgCU4hCyALIAm3RAAAAAAAAPA/oSAEt2NyRQRAQfB9JAEACyALIAm3RAAAAAAAAPA/oSAGt2NyRQRAQex9JAEAC0EAIQpBACAJSARAIAkgCmtBBE8EQCAZ/RQhIyAa/RQhJiAB/REhKiAC/REhLCAsIS0gB/0UITMCQANAIAggCkECdCIXaiEMIAz9DAAAAAAAAAAAAAAAAAAAAAD9CwAAIAMgF2ohDSAN/V0AAP1f/XUhGyAN/V0ACP1f/XUhHCAFIBdqIQ4gDv1dAAD9X/11IR0gDv1dAAj9X/11IR4gG/0MAAAAAAAAAAAAAAAAAAAAAP1MIR8gHP0MAAAAAAAAAAAAAAAAAAAAAP1MISAgHf0MAAAAAAAAAAAAAAAAAAAAAP1M/QwAAAAAAAAAAAAAAAAAAAAAIB/9UiEhIB79DAAAAAAAAAAAAAAAAAAAAAD9TP0MAAAAAAAAAAAAAAAAAAAAACAg/VIhIiAbICP9Sf0MAAAAAAAAAAAAAAAAAAAAACAh/VIhJCAcICP9Sf0MAAAAAAAAAAAAAAAAAAAAACAi/VIhJSAdICb9Sf0MAAAAAAAAAAAAAAAAAAAAACAk/VIhJyAeICb9Sf0MAAAAAAAAAAAAAAAAAAAAACAl/VIhKCAnICj9UP1TQQBHBEAgHf38ASAe/fwB/Q0AAQIDBAUGBxAREhMUFRYXISkgJyAo/Q0AAQIDCAkKCxAREhMYGRobIlAgKSAq/Tr9T/1TQQBHRUUEQEHkfSQBAAsgG/38ASAc/fwB/Q0AAQIDBAUGBxAREhMUFRYXISsgUCArICz9Ov1P/VNBAEdFRQRAQeR9JAEACyApIC39tQEgK/2uASBQ/U4hLiAAIC79GwNBAnRqIAAgLv0bAkECdGogACAu/RsBQQJ0aiAAIC79GwBBAnRq/VwAAP1WAAAB/VYAAAL9VgAAAyEvIC9BGP2tASEwIDD9DAAAAAAAAAAAAAAAAAAAAAD9OCExIFAgMf1OITIgCCAKQQAgMv1TQQBHG0ECdGohDyAPIRAgECAv/Qz///8A////AP///wD///8A/U79DAAAAAAAAAAAAAAAAAAAAAAgMP3/ASAz/fIB/QwAAAAAAOBvQAAAAAAA4G9A/fQB/fUB/ZQB/fwB/QwAAAAAAAAAAAAAAAAAAAAAIDAgMP0NCAkKCwwNDg8AAQIDBAUGB/3/ASAz/fIB/QwAAAAAAOBvQAAAAAAA4G9A/fQB/fUB/ZQB/fwB/Q0AAQIDBAUGBxAREhMUFRYXQRj9qwH9UCAP/QAAACAy/VL9CwAACyAKQQRqIQogCSAKa0EETw0ACwsLIAogCUgEQCAJIApr/RH9DAAAAAABAAAAAgAAAAMAAAD9OyE0IAggCkECdCIYaiERIBEhEiAS/QwAAAAAAAAAAAAAAAAAAAAAIBH9AAAAIDT9Uv0LAAAgAyAYaiETIBP9XQAA/V/9dSE1IBP9XQAI/V/9dSE2IAUgGGohFCAU/V0AAP1f/XUhNyAU/V0ACP1f/XUhOCA1/QwAAAAAAAAAAAAAAAAAAAAA/UwhOSA2/QwAAAAAAAAAAAAAAAAAAAAA/UwhOiA3/QwAAAAAAAAAAAAAAAAAAAAA/Uz9DAAAAAAAAAAAAAAAAAAAAAAgOf1SITsgOP0MAAAAAAAAAAAAAAAAAAAAAP1M/QwAAAAAAAAAAAAAAAAAAAAAIDr9UiE8IBn9FCE9IDUgPf1J/QwAAAAAAAAAAAAAAAAAAAAAIDv9UiE+IDYgPf1J/QwAAAAAAAAAAAAAAAAAAAAAIDz9UiE/IBr9FCFAIDcgQP1J/QwAAAAAAAAAAAAAAAAAAAAAID79UiFBIDggQP1J/QwAAAAAAAAAAAAAAAAAAAAAID/9UiFCIDT9xwEgQf1OIUMgNP3IASBC/U4hRCBDIET9UP1TQQBHBEAgN/38ASA4/fwB/Q0AAQIDBAUGBxAREhMUFRYXIUUgAf0RIUYgQyBE/Q0AAQIDCAkKCxAREhMYGRobIlEgRSBG/Tr9T/1TQQBHRUUEQEHkfSQBAAsgNf38ASA2/fwB/Q0AAQIDBAUGBxAREhMUFRYXIUcgAv0RIUggUSBHIEj9Ov1P/VNBAEdFRQRAQeR9JAEACyBIIUkgRSBJ/bUBIEf9rgEgUf1OIUogACBK/RsDQQJ0aiAAIEr9GwJBAnRqIAAgSv0bAUECdGogACBK/RsAQQJ0av1cAAD9VgAAAf1WAAAC/VYAAAMhSyBLQRj9rQEhTCBM/QwAAAAAAAAAAAAAAAAAAAAA/TghTSBRIE39TiFOIAf9FCFPIAggCkEAIE79U0EARxtBAnRqIRUgFSEWIBYgS/0M////AP///wD///8A////AP1O/QwAAAAAAAAAAAAAAAAAAAAAIEz9/wEgT/3yAf0MAAAAAADgb0AAAAAAAOBvQP30Af31Af2UAf38Af0MAAAAAAAAAAAAAAAAAAAAACBMIEz9DQgJCgsMDQ4PAAECAwQFBgf9/wEgT/3yAf0MAAAAAADgb0AAAAAAAOBvQP30Af31Af2UAf38Af0NAAECAwQFBgcQERITFBUWF0EY/asB/VAgFf0AAAAgTv1S/QsAAAsLCwv9AgEOfyMAISEgAkGAgIDAAEsEQEG2fSQBAAsgAkEDdBAFIRQgAkGAgIDAAEsEQEGyfSQBAAsgAkEDdBAFIRUgAkGAgICAAUsEQEGufSQBAAsgAkECdBAFIRYgAkGAgICAAUsEQEGqfSQBAAsgAkECdBAFIRdBACEYQQAgAUgEQANAIBggAmwhGSAYQQFqIAJsIRogGSAaTSIfRQRAQaR9JAEACyAaIARNRQRAQaR9JAEACyADIBlBAnQiIGohGyAaIBlrIRwgH0UEQEGgfSQBAAsgGiAGTUUEQEGgfSQBAAsgBSAgaiEdIBwhHiAbIBwgHSAeIAkgCCANIA4gDyAUIAIgFSACIBYgAiAXIAIQACAbIBwgHSAeIBQgAiAVIAIgFiACIBcgAiAHIAggCSAKIAsgDCAQEAIgH0UEQEGUfSQBAAsgGiATTUUEQEGUfSQBAAsgACABIAIgGyAcIB0gHiARIBIgIGogHBADIBhBAWoiGCABSA0ACwsgISQAC0UBAn8jACIBIABqQf+HBGpBEHY/AGsiAkEASgRAIAJAAEF/RgRAQX4kAQALCyABIABqQQ9qQXBxJAAgAUEAIAD8CwAgAQsCAAs=",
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
    function paint_row(from, from_rows, from_cols, xs, xs_length, ys, ys_length, fade, to, to_length) {
      let i = 0, x = 0, y = 0, color = 0, opacity = 0, still = 0, still$1 = 0, once = false, once$1 = 0, once$2 = 0;
      still = from_cols;
      still$1 = from_rows;
      once = (0 >= to_length);
      if (!(once || ((to_length - 1) < xs_length))) throw $stop("place", 68);
      if (!(once || ((to_length - 1) < ys_length))) throw $stop("place", 69);
      for (i = 0; i < to_length; i++) {
        to[i] = 0;
        x = Math.floor(xs[i]);
        y = Math.floor(ys[i]);
        if (((((x >= 0) ? (y >= 0) : false) ? (x < still) : false) ? (y < still$1) : false)) {
          once$1 = $i32(y);
          if (!(once$1 >>> 0 < from_rows)) throw $stop("place", 71);
          once$2 = $i32(x);
          if (!(once$2 >>> 0 < from_cols)) throw $stop("place", 71);
          color = from[(Math.imul(once$1, from_cols) + once$2 | 0)];
          opacity = (color >>> 24);
          if ((opacity !== 0)) {
            to[i] = ((((color & 16777215) >>> 0) | ((($i32($nearest(Math.max(0, Math.min((opacity * fade), 255)))) >>> 0) << 24) >>> 0)) >>> 0);
          }
        }
      }
    }
    function frame(from, from_rows, from_cols, xs, xs_length, ys, ys_length, u, u_rows, u_cols, v, v_rows, v_cols, block, left, top, part, fade, to, to_length) {
      let bx = null, by = null, x0 = null, y0 = null, y = 0, from$1 = 0, to$2 = 0, row_x_size = 0, row_y_size = 0, still = null, still$1 = null, still$2 = null, still$3 = null, still$4 = null, still$5 = null, still$6 = null, once = false;
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 82);
      bx = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 83);
      by = new Float64Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 84);
      x0 = new Int32Array(from_cols);
      if (!(from_cols >= 0 && from_cols * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 85);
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
        if (!(once = ((from$1 >>> 0) <= (to$2 >>> 0)))) throw $stop("place", 87);
        if (!((to$2 >>> 0) <= (xs_length >>> 0))) throw $stop("place", 87);
        row_x_size = (to$2 - from$1 | 0);
        if (!once) throw $stop("place", 88);
        if (!((to$2 >>> 0) <= (ys_length >>> 0))) throw $stop("place", 88);
        row_y_size = row_x_size;
        find_blocks(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, u_cols, u_rows, block, left, top, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols);
        trace_row(xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, still, from_cols, still$1, from_cols, still$2, from_cols, still$3, from_cols, still$4, u_rows, u_cols, still$5, v_rows, v_cols, part);
        if (!once) throw $stop("place", 91);
        if (!((to$2 >>> 0) <= (to_length >>> 0))) throw $stop("place", 91);
        paint_row(still$6, from_rows, from_cols, xs.subarray(from$1), row_x_size, ys.subarray(from$1), row_y_size, fade, to.subarray(from$1), row_x_size);
      }
    }
    return { $reset: reset$, frame: frame };
  },
});
