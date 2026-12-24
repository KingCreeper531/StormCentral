import { describe, expect, it } from "vitest";
import { cleanElevation, SEA_LEVEL } from "./elevation";

const SIZE = 256;
/** A Terrarium tile with the height each pixel gets from `at`. */
function tile(at: (x: number, y: number) => number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const v = Math.round((at(x, y) + 32768) * 256);
      px.set([v >> 16, (v >> 8) & 255, v & 255, 255], (y * SIZE + x) * 4);
    }
  return px;
}
const height = (px: Uint8ClampedArray, x: number, y: number) => {
  const p = (y * SIZE + x) * 4;
  return px[p]! * 256 + px[p + 1]! + px[p + 2]! / 256 - 32768;
};
const OKLAHOMA = { z: 8, x: 58, y: 101 };
const MONTEREY = { z: 8, x: 41, y: 99 };

describe("cleanElevation", () => {
  it("leaves ordinary ground as it is", () => {
    const hills = (x: number, y: number) => 400 + 60 * Math.sin(x / 9) * Math.cos(y / 7);
    const px = tile(hills);
    const before = px.slice();
    expect(cleanElevation(px, SIZE, OKLAHOMA)).toBe(false);
    // Byte by byte: toEqual takes seconds over a whole tile.
    expect(px.every((v, i) => v === before[i])).toBe(true);
  });

  it("holds the sea at its surface and keeps the land beside it", () => {
    // A coast: 200 m of cliff on the right, a canyon 3,000 m deep on the left.
    const px = tile((x) => (x < 128 ? -3000 + 10 * x : 200));
    expect(cleanElevation(px, SIZE, MONTEREY)).toBe(true);
    for (const x of [0, 60, 127]) expect(height(px, x, 40)).toBe(SEA_LEVEL);
    expect(height(px, 128, 40)).toBe(200);
  });

  it("keeps polders and the dry land that is lower than the sea", () => {
    const polder = tile(() => -6);
    expect(cleanElevation(polder, SIZE, { z: 8, x: 131, y: 83 })).toBe(false);
    // Badwater, Death Valley: -86 m.
    const n = 2 ** 10;
    const at = { z: 10, x: Math.floor(((-116.83 + 180) / 360) * n), y: Math.floor(((1 - Math.asinh(Math.tan((36.25 * Math.PI) / 180)) / Math.PI) / 2) * n) };
    const valley = tile(() => -85);
    expect(cleanElevation(valley, SIZE, at)).toBe(false);
    // The same height off Monterey is sea.
    const sea = tile(() => -85);
    cleanElevation(sea, SIZE, MONTEREY);
    expect(height(sea, 10, 10)).toBe(SEA_LEVEL);
  });

  it("mends the wild values at a reservoir's shore", () => {
    // As the zoom 10 tile has them at Lake Thunderbird, Norman: 694, 141 and -261 m around a lake at 323 m.
    const wild: Record<string, number> = { "100,100": 694, "100,102": 141, "100,96": -261, "101,96": 916, "101,97": 563, "50,50": 203 };
    const px = tile((x, y) => wild[`${x},${y}`] ?? 323 + ((x * 7 + y * 3) % 11));
    expect(cleanElevation(px, SIZE, OKLAHOMA)).toBe(true);
    for (const k of Object.keys(wild)) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      expect(height(px, x, y), k).toBeGreaterThan(300);
      expect(height(px, x, y), k).toBeLessThan(350);
    }
  });

  it("keeps a real peak: the ground around it falls away on every side", () => {
    const px = tile((x, y) => 4300 - 90 * Math.hypot(x - 128, y - 128));
    cleanElevation(px, SIZE, { z: 9, x: 105, y: 194 });
    expect(height(px, 128, 128)).toBe(4300);
  });
});
