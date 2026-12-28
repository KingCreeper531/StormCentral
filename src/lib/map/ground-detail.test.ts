import { describe, expect, it } from "vitest";
import { groundDetail, groundHeight, groundQuality, groundSteps, slowDevice } from "./ground-detail";

describe("how finely the ground is painted", () => {
  it("goes by the device", () => {
    expect(groundQuality({ touch: true, pixels: 2.6, slow: false })).toBe(1.5);
    expect(groundQuality({ touch: false, pixels: 1, slow: false })).toBe(1);
    expect(groundQuality({ touch: false, pixels: 2, slow: false })).toBe(2);
    expect(groundQuality({ touch: true, pixels: 3, slow: true })).toBe(1);
  });
  it("gives coarser pictures first, then the mesh", () => {
    expect(groundSteps(2)).toBe(3);
    expect([0, 1, 2, 3].map((n) => groundDetail(2, n, false))).toEqual([
      { quality: 2, mesh: 128 },
      { quality: 1.5, mesh: 128 },
      { quality: 1, mesh: 128 },
      { quality: 1, mesh: 64 },
    ]);
    expect(groundDetail(1.5, groundSteps(1.5), false)).toEqual({ quality: 1, mesh: 64 });
    expect(groundDetail(1, groundSteps(1), false)).toEqual({ quality: 1, mesh: 64 });
  });
  it("paints at the least while the loop plays, and keeps the mountains' shape", () => {
    expect(groundDetail(2, 0, true)).toEqual({ quality: 1, mesh: 128 });
  });
  it("only takes a device for slow that says so", () => {
    expect(slowDevice({})).toBe(false);
    expect(slowDevice({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe(true);
    expect(slowDevice({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe(true);
    expect(slowDevice({ hardwareConcurrency: 8 })).toBe(false);
  });
  it("has its true height among the houses, and gets there without a step", () => {
    expect(groundHeight(1.5, 9)).toBe(1.5);
    expect(groundHeight(1.5, 14)).toBe(1.5);
    expect(groundHeight(1.5, 15)).toBeCloseTo(1.25);
    expect(groundHeight(1.5, 16)).toBe(1);
    expect(groundHeight(2, 18)).toBe(1);
    expect(groundHeight(1, 12)).toBe(1);
    for (let z = 13.9; z < 16.1; z += 0.05) {
      const step = groundHeight(3, z) - groundHeight(3, z + 0.05);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.08);
    }
  });
});
