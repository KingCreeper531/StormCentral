/**
 * Today's future radar on MRMS scans: the app's real code, on views like a
 * person's. Built with esbuild, called by methods.py:
 *   node app.mjs <older> <newer> <minutes between> <factor> <out>
 * Scans are 1750 x 3500 bytes, half a dBZ per step. The output holds the
 * scans 10, 20, 30, 40, 44, 50 and 60 minutes ahead.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { advectFrames, echoIntensity, motionField } from "../../src/lib/radar/nowcast";
import palette from "./n0q.json";

const [older, newer, gap, factor, out] = process.argv.slice(2) as [string, string, string, string, string];
const H = 1750;
const W = 3500;
const VIEW = 350;
const MARGIN = 52;
const LEADS = [10, 20, 30, 40, 44, 50, 60];
const scans = [older, newer].map((p) => new Uint8Array(readFileSync(p)));
const result = new Uint8Array(LEADS.length * H * W);

/** A scan in the colors of the app's own tiles. */
function colors(q: Uint8Array): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(q.length * 4);
  for (let i = 0; i < q.length; i++) {
    if (!q[i]) continue;
    const c = palette[Math.min(255, q[i]! + 65)]!;
    rgba.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
  }
  return rgba;
}

let skipped = 0;
for (let vy = 0; vy < H; vy += VIEW)
  for (let vx = 0; vx < W; vx += VIEW) {
    const x0 = Math.max(0, vx - MARGIN);
    const y0 = Math.max(0, vy - MARGIN);
    const w = Math.min(W, vx + VIEW + MARGIN) - x0;
    const h = Math.min(H, vy + VIEW + MARGIN) - y0;
    const [a, b] = scans.map((s) => {
      const cut = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) cut.set(s.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
      return cut.map((q) => (q === 255 ? 0 : q));
    }) as [Uint8Array, Uint8Array];
    const m = motionField(echoIntensity(colors(a), w, h), echoIntensity(colors(b), w, h), w, h, Number(factor));
    // Pictures whose red is the strength itself, so it can be read back.
    const values = new Uint8ClampedArray(w * h * 4);
    b.forEach((q, i) => values.set([q, 0, 0, 255], i * 4));
    const keep = (lead: number, pic: Uint8ClampedArray) => {
      const at = LEADS.indexOf(lead) * H * W;
      for (let y = vy; y < vy + VIEW; y++) for (let x = vx; x < vx + VIEW; x++) result[at + y * W + x] = pic[((y - y0) * w + x - x0) * 4]!;
    };
    if (!m) {
      skipped++;
      for (const lead of LEADS) keep(lead, values);
      continue;
    }
    let step = 0;
    for (const pic of advectFrames(values, w, h, m, 6, 10 / Number(gap))) keep(++step * 10, pic);
    step = 0;
    for (const pic of advectFrames(values, w, h, m, 4, 11 / Number(gap))) if (++step === 4) keep(44, pic);
  }
writeFileSync(out, result);
console.log(skipped);
