import { describe, expect, it } from "vitest";
import { cloudTemps, colorTemp, grayClouds, grayOf } from "./gray-clouds";

/** A picture from rows of colors. */
const picture = (rows: number[][][]) => ({ w: rows[0]!.length, rgba: new Uint8ClampedArray(rows.flat().flatMap((c) => (c.length === 4 ? c : [...c, 255]))) });
const RED = [255, 0, 0];
const DARK_RED = [77, 0, 0];
const CYAN = [0, 255, 255];
const gray = (g: number) => [g, g, g];

describe("NASA's infrared in gray", () => {
  it("reads the temperatures of NASA's own table", () => {
    // From Clean_Longwave_Infrared_Window_Band.xml.
    for (const [c, t] of [[RED, -61.1], [[255, 128, 0], -56.1], [[77, 255, 0], -44.1], [[0, 102, 171], -25.6], [CYAN, -19.6], [DARK_RED, -68.1], [[127, 0, 127], -91.1]] as const) expect(colorTemp(c[0]!, c[1]!, c[2]!), c.join()).toBeCloseTo(t, 0);
    const { rgba, w } = picture([[gray(152), gray(105), gray(74)]]);
    expect([...cloudTemps(rgba, w)].map(Math.round)).toEqual([-2, 17, 29]);
  });

  it("the colder, the whiter, with no color left", () => {
    const { rgba, w } = picture([[gray(80), CYAN, [0, 255, 0], RED]]);
    grayClouds(rgba, w);
    const px = [0, 1, 2, 3].map((i) => [...rgba.slice(4 * i, 4 * i + 4)]);
    for (const [r, g, b, a] of px) expect([g, b, a]).toEqual([r, r, 255]);
    const whites = px.map((p) => p[0]!);
    expect([...whites].sort((a, b) => a - b)).toEqual(whites);
    expect(grayOf(-75)).toBe(255);
  });

  it("tells the gray of the coldest tops from the gray of warm ground by what is around it", () => {
    const top = picture([[RED, DARK_RED, RED], [DARK_RED, gray(102), DARK_RED], [RED, DARK_RED, RED]]);
    expect(cloudTemps(top.rgba, top.w)[4]).toBeLessThan(-74);
    const ground = picture([[CYAN, CYAN, CYAN], [CYAN, gray(180), CYAN], [CYAN, CYAN, CYAN]]);
    expect(cloudTemps(ground.rgba, ground.w)[4]).toBeGreaterThan(-20);
  });

  it("leaves what is see-through as it is", () => {
    const { rgba, w } = picture([[[0, 0, 0, 0], gray(100)]]);
    grayClouds(rgba, w);
    expect([...rgba.slice(0, 4)]).toEqual([0, 0, 0, 0]);
  });
});
