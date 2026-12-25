import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { heightAround, unpackHeights, valleyDepth, valleyShare } from "./valley";

const FOLDER = "public/valleys";
const load = vi.fn(async (name: string) => readFileSync(`${FOLDER}/${name}.txt`, "utf8"));

describe("the height of the land around a place", () => {
  it("is known in the mountains, and one file serves its neighbours", async () => {
    // Bozeman lies at 1,364 m under the Bridger Range, Leadville at 3,030 m between two ranges.
    expect(await heightAround(45.78, -111.15, load)).toSatisfy((h: number) => h > 1360 && h < 1480);
    expect(await heightAround(45.68, -111.05, load)).toSatisfy((h: number) => h > 1450 && h < 1750);
    expect(await heightAround(39.25, -106.3, load)).toSatisfy((h: number) => h > 3050 && h < 3400);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("asks for nothing on flat land, and has nothing to say abroad", async () => {
    const none = vi.fn();
    expect(await heightAround(26.1, -80.2, none)).toBe("flat");
    expect(await heightAround(51.5, -0.1, none)).toBeNull();
    expect(await heightAround(21.3, -157.9, none)).toBeNull();
    expect(none).not.toHaveBeenCalled();
  });

  it("is smooth from one file to the next", async () => {
    for (const [a, b] of [[[41.9999, -111.3], [42.0001, -111.3]], [[40.5, -112.0001], [40.5, -111.9999]]] as const) {
      const [x, y] = [await heightAround(a[0], a[1], load), await heightAround(b[0], b[1], load)] as number[];
      expect(Math.abs(x! - y!)).toBeLessThan(2);
    }
  });

  it("a file that didn't come or is broken is asked for again", async () => {
    const bad = vi.fn().mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce("???").mockImplementation(load);
    await expect(heightAround(35.6, -82.5, bad)).rejects.toThrow("503");
    await expect(heightAround(35.6, -82.5, bad)).rejects.toThrow("can't be read");
    expect(await heightAround(35.6, -82.5, bad)).toBeGreaterThan(600);
  });

  it("every file can be read and has land's heights", () => {
    const files = readdirSync(FOLDER);
    expect(files.length).toBeGreaterThan(150);
    for (const f of files) {
      const heights = unpackHeights(readFileSync(`${FOLDER}/${f}`, "utf8"));
      expect(heights).toHaveLength(41 * 41);
      expect(Math.min(...heights) * 5).toBeGreaterThan(-90);
      expect(Math.max(...heights) * 5).toBeLessThan(4200);
    }
  });
});

it("how deep: nothing on a ridge, all of it in a deep valley, a third on flat land", () => {
  expect([100, 30, 0, -60, -400].map(valleyShare)).toEqual([0, 0, 1 / 3, 1, 1]);
  expect(valleyDepth(1300, 1400)).toBe(1);
  expect(valleyDepth(1300, "flat")).toBeCloseTo(1 / 3);
  expect(valleyDepth(1300, null)).toBe(0);
  expect(valleyDepth(NaN, 1300)).toBe(0);
});
