import { describe, expect, it } from "vitest";
import { ACROSS, HALF_KM, NODES, RISE_KM, STEP_KM } from "./solve";
import type { StormWind } from "./storm-wind";
import { ARROW_KM, ARROW_MS, arrowHeight, arrowMesh, roughly, WIND_HALF_KM } from "./wind-look";

/** A wind that's known at some nodes only: `at` gives it for a place (km from the middle) and a height above the ground. */
function windOf(at: (x: number, y: number, z: number) => [number, number] | null): StormWind {
  const [east, north] = [new Float32Array(NODES).fill(NaN), new Float32Array(NODES).fill(NaN)];
  for (let n = 0; n < NODES; n++) {
    const got = at((n % ACROSS) * STEP_KM - HALF_KM, (Math.floor(n / ACROSS) % ACROSS) * STEP_KM - HALF_KM, Math.floor(n / (ACROSS * ACROSS)) * RISE_KM);
    if (got) [east[n], north[n]] = got;
  }
  return { groundKm: 0.2, east, north, strong: false, up: null, rising: null, sinking: null, fromKm: 1 };
}
/** The corners' spread along one of the axes (0 east, 1 north, 2 up). */
const spread = (positions: Float32Array, axis: number) => {
  const v = positions.filter((_, i) => i % 3 === axis);
  return [Math.min(...v), Math.max(...v)] as const;
};
const only = (wind: [number, number]) => windOf((x, y) => (x === 0 && y === 0 ? wind : null));

describe("the arrows of a storm's wind", () => {
  it("has the same grid as the wind", () => {
    expect(WIND_HALF_KM).toBe(HALF_KM);
    expect(arrowMesh(windOf((x, y) => (x === HALF_KM && y === -HALF_KM ? [20, 0] : null)), 3, null, 60, 1).indices.length).toBeGreaterThan(0);
  });

  it("points the way the air goes, as long as it's fast", () => {
    const { positions } = arrowMesh(only([ARROW_MS, 0]), 3, null, 30, 1);
    const [west, east] = spread(positions, 0);
    expect(east - west).toBeCloseTo(ARROW_KM, 5);
    // The thick end, and with it the point, is in the east.
    const thick = [...positions].flatMap((v, i) => (i % 3 === 1 && Math.abs(v) > 0.3 ? [positions[i - 1]!] : []));
    expect(Math.min(...thick)).toBeGreaterThan(0);
    const up = spread(arrowMesh(only([0, -ARROW_MS / 2]), 3, null, 30, 1).positions, 1);
    expect(up[1] - up[0]).toBeCloseTo(ARROW_KM / 2, 5);
  });

  it("stands at the height that was picked, round however tall heights are drawn", () => {
    const wind = only([ARROW_MS, 0]);
    expect(arrowHeight(wind, 3)).toBeCloseTo(3.2);
    expect(arrowHeight(wind, 0)).toBeCloseTo(0.2);
    const { positions, top } = arrowMesh(wind, 3, null, 30, 2);
    const [low, high] = spread(positions, 2);
    const [south, north] = spread(positions, 1);
    expect(top).toBeCloseTo(3.2);
    expect((low + high) / 2).toBeCloseTo(3.2, 5);
    expect((high - low) * 2).toBeCloseTo((north - south), 0);
  });

  it("can leave the storm's own motion out", () => {
    const wind = only([25, 10]);
    expect(arrowMesh(wind, 3, { east: 25, north: 10 }, 30, 1).indices.length).toBe(0);
    const [west, east] = spread(arrowMesh(wind, 3, { east: 5, north: 10 }, 30, 1).positions, 0);
    expect(east - west).toBeCloseTo(ARROW_KM, 5);
  });

  it("has none where the wind isn't known, or past the view", () => {
    const half = windOf((x) => (x < 0 ? [20, 0] : null));
    expect(spread(arrowMesh(half, 3, null, 60, 1).positions, 0)[1]).toBeLessThan(ARROW_KM / 2);
    expect(arrowMesh(windOf(() => null), 3, null, 60, 1)).toMatchObject({ top: null });
    const all = arrowMesh(windOf(() => [20, 0]), 3, null, 60, 1).indices.length;
    const near = arrowMesh(windOf(() => [20, 0]), 3, null, 10, 1);
    expect(near.indices.length).toBeLessThan(all / 3);
    expect(spread(near.positions, 1)[1]).toBeLessThan(11);
  });
});

it("says a speed as a range, never as one number", () => {
  expect(roughly(17.3)).toEqual([15, 20]);
  expect(roughly(20)).toEqual([20, 25]);
  // A third off is usual, so a strong one gets a wider range.
  expect(roughly(43)).toEqual([40, 50]);
  expect(roughly(4.9)).toBeNull();
  expect(roughly(NaN)).toBeNull();
});
