import { describe, expect, it } from "vitest";
import { drawTile, patternCell, REPEAT, TILE } from "./draw";
import { MASK_SIZE } from "./mask";
import { cellsOf } from "./mask-pack";
import { ZONE } from "./shown";

const square = (paint: (x: number, y: number) => number) => {
  const zones = Uint8Array.from({ length: MASK_SIZE * MASK_SIZE }, (_, i) => paint(i % MASK_SIZE, Math.floor(i / MASK_SIZE)));
  return { zones, cells: cellsOf(zones) };
};
const alpha = (image: Uint8ClampedArray, size: number, x: number, y: number) => image[(y * size + x) * 4 + 3]!;
const inked = (image: Uint8ClampedArray) => {
  let n = 0;
  for (let i = 3; i < image.length; i += 4) if (image[i]) n++;
  return n / (image.length / 4);
};
const all = [ZONE.high, ZONE.levee, ZONE.unknown, ZONE.none] as const;

describe("the patterns", () => {
  it("leave most of the radar uncovered, and none is like another", () => {
    const cells = all.map((z) => patternCell(z, "dark", 2));
    for (const c of cells) {
      expect(inked(c)).toBeGreaterThan(0.03);
      expect(inked(c)).toBeLessThan(0.4);
    }
    expect(new Set(cells.map((c) => c.join())).size).toBe(all.length);
  });

  it("have high-risk stripes that run down to the right, the other way from the outlook's hatch, and twice as far apart", () => {
    const c = patternCell(ZONE.high, "light", 1);
    for (let i = 0; i < REPEAT; i++) expect(alpha(c, REPEAT, i, i)).toBeGreaterThan(200);
    const stripes = Array.from({ length: REPEAT }, (_, x) => alpha(c, REPEAT, x, 0) > 200);
    expect(stripes.filter((on, x) => on && !stripes[(x + REPEAT - 1) % REPEAT])).toHaveLength(2);
  });

  it("go on across tiles: a repeat fits a whole number of times", () => {
    expect(TILE % REPEAT).toBe(0);
  });
});

describe("drawTile", () => {
  it("draws nothing where FEMA has mapped no such zone", () => {
    expect(drawTile(square(() => ZONE.other), 13, 2046, 3381, "dark", 1)).toBeNull();
    // Only the other half of the square has one.
    expect(drawTile(square((x) => (x > 600 ? ZONE.high : ZONE.other)), 14, 4092, 6762, "dark", 1)).toBeNull();
  });

  it("keeps each pattern inside its zone, at every zoom", () => {
    const half = square((x) => (x < MASK_SIZE / 4 ? ZONE.high : ZONE.other));
    for (const [z, x, y] of [[13, 2046, 3381], [14, 4092, 6762]] as const) {
      const image = drawTile(half, z, x, y, "dark", 1)!;
      const edge = z === 13 ? TILE / 4 : TILE / 2;
      let left = 0;
      let right = 0;
      for (let py = 0; py < TILE; py++) for (let px = 0; px < TILE; px++) {
        if (!alpha(image, TILE, px, py)) continue;
        if (px < edge) left++;
        else right++;
      }
      expect(left).toBeGreaterThan(1000);
      expect(right).toBe(0);
    }
  });

  it("outlines high-risk areas only close in, where a small one isn't all outline", () => {
    const pond = square((x, y) => (Math.hypot(x - 100, y - 100) < 10 ? ZONE.high : ZONE.other));
    // Along the pond's rim, between the stripes.
    const rim = (z: number) => {
      const parts = 2 ** (z - 13);
      const image = drawTile(pond, z, 2046 * parts, 3381 * parts, "dark", 1)!;
      const scale = (TILE * parts) / MASK_SIZE;
      let on = 0;
      for (let a = 0; a < 360; a++) on += +(alpha(image, TILE, Math.round((100.5 + 10 * Math.cos(a)) * scale), Math.round((100.5 + 10 * Math.sin(a)) * scale)) > 100);
      return on / 360;
    };
    expect(rim(14)).toBeLessThan(0.45);
    expect(rim(15)).toBeGreaterThan(0.6);
  });

  it("joins the squares' tiles without a gap at the edge, and works far past the squares' own detail", () => {
    const full = square(() => ZONE.high);
    const cell = patternCell(ZONE.high, "photo", 2);
    const image = drawTile(full, 18, 2047 * 32 - 1, 3382 * 32 - 1, "photo", 2)!;
    const size = TILE * 2;
    for (let i = 0; i < size; i++) expect(alpha(image, size, i, size - 1)).toBe(alpha(cell, REPEAT * 2, i % (REPEAT * 2), REPEAT * 2 - 1));
  });
});
