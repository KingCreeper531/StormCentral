import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { describe, expect, it } from "vitest";
import { parseLevel2 } from "@/lib/pro/nexrad/level2";
import { parseLevel3 } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, type Sweep } from "@/lib/pro/nexrad/sweep";
import { levelAt } from "@/lib/pro/nexrad/sweep-read";
import { sweepColors } from "@/lib/pro/nexrad/sweep-colors";
import { DECODED_SCALES, type DecodedScaleId } from "@/lib/pro/scales";
import { dice } from "@/lib/stormy/kernels/reference/sweeps";
import { buildPalette, encodeGif, pickColors, sampleIndices, type GifJob } from "./gif";

/** The file as gifenc made it. */
function before({ pictures, width, height, delays }: GifJob): Uint8Array {
  const samples = sampleIndices(pictures.length, 4).map((i) => pictures[i]!);
  const palette = buildPalette(samples, (rgba, n) => quantize(rgba, n, { format: "rgb565" }));
  const gif = GIFEncoder();
  pictures.forEach((p, k) => gif.writeFrame(applyPalette(p, palette, "rgb565"), width, height, { palette: k === 0 ? palette : undefined, delay: delays[k], repeat: 0 }));
  gif.finish();
  return gif.bytes();
}
function now(job: GifJob) {
  const making = encodeGif(job);
  const told: number[] = [];
  let step = making.next();
  for (; !step.done; step = making.next()) told.push(step.value);
  return { file: step.value, told };
}
function sameFile(job: GifJob, what: string) {
  const want = before(job);
  const { file, told } = now(job);
  expect(told, what).toEqual(Array.from({ length: job.pictures.length + 1 }, (_, i) => i));
  expect(file.length, what).toBe(want.length);
  expect(Buffer.compare(file, want), what).toBe(0);
}
const job = (width: number, height: number, pictures: Uint8ClampedArray[]): GifJob => ({ width, height, pictures, delays: pictures.map((_, i) => (i === pictures.length - 1 ? 1500 : 400)) });
const picture = (width: number, height: number, color: (x: number, y: number) => readonly number[]) => {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out.set([...color(x, y), 255], (y * width + x) * 4);
  return out;
};

const at = join(__dirname, "../pro/nexrad/__fixtures__");
const file = (name: string) => new Uint8Array(readFileSync(join(at, name)));
/** A real scan on a dark map with roads and places, `km` from the middle to the side: hard edges and soft ones, as on screen. */
function drawn(sweep: Sweep, scale: DecodedScaleId, km: number, width: number, height: number) {
  const colors = sweepColors(sweep, DECODED_SCALES[scale]);
  const lut = azimuthIndex(sweep);
  const per = (2 * km) / width / 111;
  return picture(width, height, (x, y) => {
    const land = 20 + 6 * Math.sin(x / 31) * Math.cos(y / 17);
    const map = x % 47 === 0 || (x + 2 * y) % 83 === 0 ? [70, 74, 82] : [land, land + 2, land + 7];
    const l = levelAt(sweep, sweep.lat + (height / 2 - y) * per, sweep.lon + (x - width / 2) * per * 1.22, lut);
    const a = l < 0 ? 0 : (colors[4 * l + 3]! / 255) * 0.85;
    return map.map((m, k) => m * (1 - a) + a * (colors[4 * l + k] ?? 0));
  });
}

describe("GIFs", () => {
  it("are byte for byte the ones gifenc made, from real radar", () => {
    const rain = (parseLevel2(file("KTLX_cut1_V06"), "REF", 0.5) as { sweep: Sweep }).sweep;
    const wind = parseLevel3(file("TLX_N1G_2026_10_19_15_52_10")) as Sweep;
    sameFile(job(360, 240, [150, 140, 120, 100, 70].map((km) => drawn(rain, "ref", km, 360, 240))), "rain");
    sameFile(job(240, 426, [90, 100].map((km) => drawn(wind, "vel", km, 240, 426))), "wind");
  });

  it("are the same from pictures nobody would draw", () => {
    const x = dice(5);
    const byte = () => Math.floor(x() * 256);
    // Noise uses every code there is, over and over. (Of 4,000 colors: with all there are, gifenc takes half a minute.)
    const rough = () => byte() & 0xf1;
    sameFile(job(200, 150, [0, 1].map(() => picture(200, 150, () => [rough(), rough(), rough()]))), "noise");
    sameFile(job(120, 80, [picture(120, 80, () => { const g = byte(); return [g, g, g]; })]), "gray noise");
    sameFile(job(64, 64, [0, 1, 2].map((k) => picture(64, 64, () => [200, 30 + k, 10]))), "one color each");
    sameFile(job(64, 64, [picture(64, 64, () => [0, 0, 0])]), "black");
    sameFile(job(90, 60, [picture(90, 60, (a, b) => [a * 2, b * 4, (a * b) % 256])]), "gradients");
    sameFile(job(2, 2, [picture(2, 2, (a, b) => [255 * a, 0, 255 * b])]), "four pixels");
    // Few colors, long rows and one that changes all the time.
    const some = Array.from({ length: 5 }, () => [byte(), byte(), byte()]);
    sameFile(job(300, 100, [0, 1, 2, 3, 4, 5].map((k) => picture(300, 100, (a, b) => some[b < 50 ? Math.floor(a / 60) : (a * a + b + k) % 5]!))), "five colors");
  });

  it("share the palette gifenc picked, however many colors there are and may be", () => {
    const x = dice(9);
    for (let n = 0; n < 40; n++) {
      const [size, spread, most] = [1 + Math.floor(x() ** 3 * 8000), 1 + x() * 255, 1 + Math.floor(x() * 254)];
      const middle = [x() * 255, x() * 255, x() * 255];
      const px = picture(size, 1, () => middle.map((m) => m + (x() - 0.5) * spread));
      expect(pickColors(px, most), `${size} pixels, ${most} colors`).toEqual(quantize(px, most, { format: "rgb565" }));
    }
  });
});

it("samples a loop from its first picture to its last", () => {
  expect(sampleIndices(12, 4)).toEqual([0, 4, 7, 11]);
  expect(sampleIndices(2, 4)).toEqual([0, 1]);
  expect(sampleIndices(5, 1)).toEqual([4]);
  expect(sampleIndices(0, 4)).toEqual([]);
});
