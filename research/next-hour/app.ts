/**
 * Today's future radar on MRMS scans: the app's real code, on views like a
 * person's. Since #412 the app looks 130 km past the view (nowcast.worker.ts,
 * sight.ts), and so does this; the proof was made with the version before. Built with esbuild, called by methods.py:
 *   node app.mjs <older> <newer> <minutes between> <factor> <out>
 * Scans are 1750 x 3500 bytes, half a dBZ per step. The output holds the
 * scans 10, 20, 30, 40, 44, 50 and 60 minutes ahead.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { advectFrames, echoCover, echoIntensity, motionAround, motionField, motionOn, type Around } from "../../src/lib/radar/nowcast";
import palette from "./n0q.json";

const [older, newer, gap, factor, out] = process.argv.slice(2) as [string, string, string, string, string];
const H = 1750;
const W = 3500;
/** 770 km, or with SMALL a phone's 275 km. */
const SMALL = !!process.env.SMALL;
const VIEW = SMALL ? 125 : 350;
const MARGIN = Math.round(VIEW * 0.15);
/** 130 km. Around a small view the app measures the motion there too; a large one is enough by itself (nowcast.worker.ts, FINE_KM). */
const AHEAD = 62;
const PIXEL_KM = 2.1;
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
    /** The part of both scans up to `by` cells past the view. */
    const part = (by: number) => {
      const [x0, y0] = [Math.max(0, vx - by), Math.max(0, vy - by)];
      const [w, h] = [Math.min(W, vx + VIEW + by) - x0, Math.min(H, vy + VIEW + by) - y0];
      const cuts = scans.map((s) => {
        const cut = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) cut.set(s.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
        return cut.map((q) => (q === 255 ? 0 : q));
      });
      // Pictures whose red is the strength itself, so it can be read back.
      const values = new Uint8ClampedArray(w * h * 4);
      cuts[1]!.forEach((q, i) => q && values.set([q, 0, 0, 255], i * 4));
      const echoes = () => cuts.map((c) => echoIntensity(colors(c), w, h)) as [Float32Array, Float32Array];
      return { x0, y0, w, h, values, echoes };
    };
    const own = part(MARGIN);
    const wide = part(AHEAD);
    const { x0, y0, w, h, values } = own;
    const place = { left: wide.x0 - x0, top: wide.y0 - y0, px: 1, py: 1 };
    const keep = (lead: number, pic: Uint8ClampedArray) => {
      const at = LEADS.indexOf(lead) * H * W;
      for (let y = vy; y < vy + VIEW; y++) for (let x = vx; x < vx + VIEW; x++) result[at + y * W + x] = pic[((y - y0) * w + x - x0) * 4]!;
    };
    const opts = { pixelKm: PIXEL_KM };
    const byWide = () => {
      const [older, newer] = wide.echoes();
      const around = echoCover(newer) > 0 && motionAround(older, newer, wide.w, wide.h, { x: -place.left, y: -place.top, w, h }, Number(factor), opts);
      return around ? motionOn(around, place) : null;
    };
    const m = SMALL ? byWide() : (motionField(...own.echoes(), w, h, Number(factor), opts) ?? byWide());
    if (!m) {
      skipped++;
      for (const lead of LEADS) keep(lead, values);
      continue;
    }
    const around: Around = { rgba: wide.values, w: wide.w, h: wide.h, ...place };
    let step = 0;
    for (const pic of advectFrames(values, w, h, m, 6, 10 / Number(gap), undefined, { around })) keep(++step * 10, pic);
    step = 0;
    for (const pic of advectFrames(values, w, h, m, 4, 11 / Number(gap), undefined, { around })) if (++step === 4) keep(44, pic);
  }
writeFileSync(out, result);
console.log(skipped);
