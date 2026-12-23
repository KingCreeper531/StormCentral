import { afterEach, describe, expect, it } from "vitest";
import { alignTo, encodeSweep, gateValues, resample, valuesOn, type Grid } from "@/lib/pro/nexrad/polar";
import { useEngine as run } from "../runtime";
import { dice, messySweep, same } from "./reference/sweeps";

afterEach(() => run());

/** The levels as they were worked out in plain TypeScript, before Stormy. */
function encode(values: Float32Array, lo: number, hi: number, step: number) {
  const top = 2 + Math.max(0, Math.round((hi - lo) / step));
  const data = top < 256 ? new Uint8Array(values.length) : new Uint16Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (v !== v) continue;
    const l = 2 + Math.round((v - lo) / step);
    data[i] = l < 2 ? 2 : l > top ? top : l;
  }
  return data;
}

describe("a sweep's levels", () => {
  it("are the ones the TypeScript gave", () => {
    const x = dice(3);
    const special = [NaN, -0, 0, Infinity, -Infinity, 1e30, -1e30, 1e-40];
    const values = Float32Array.from({ length: 40_000 }, () => (x() < 0.1 ? special[Math.floor(x() * 8)]! : x() < 0.3 ? Math.round(x() * 80 - 40) / 4 : (x() - 0.5) * 30));
    const grid: Grid = { lat: 0, lon: 0, heightM: 0, time: 0, elevation: 0, nRadials: 1, nGates: 1, firstGateKm: 0, gateKm: 1, azStart: new Float32Array(1), azWidth: new Float32Array(1) };
    for (const [lo, hi, step] of [[-8, 8, 0.01], [0, 100, 1], [-10, 10, 0.5], [-7.25, 9, 0.25], [0, 0, 1], [3, 1, 1]] as const)
      for (const engine of ["wasm", "js"] as const) {
        run(engine);
        const got = encodeSweep(grid, values, lo, hi, step).data;
        const want = encode(values, lo, hi, step);
        expect(got.constructor).toBe(want.constructor);
        same(got, want, `${lo} to ${hi} by ${step}, ${engine}`);
      }
  });

  it("are found on another sweep's gates, whatever their spacing", () => {
    const from = messySweep(5, { gates: 400, holes: 0.2, lost: 0.05 });
    const to = [
      messySweep(6, { gates: 300 }),
      messySweep(7, { gates: 500 }),
      messySweep(8, { radials: 360, gates: 90, gateKm: 1, firstKm: 0.5 }),
      messySweep(9, { gates: 700, gateKm: 0.125, firstKm: 0 }),
      messySweep(10, { gates: 20, firstKm: 400 }),
      from,
    ];
    const values = gateValues(from, 0.3);
    for (const grid of to) {
      const { radial, gate } = alignTo(from, grid);
      const want = new Float32Array(grid.nRadials * grid.nGates).fill(NaN);
      for (let r = 0; r < grid.nRadials; r++) for (let g = 0; g < grid.nGates; g++) if (radial[r]! >= 0 && gate[g]! >= 0) want[r * grid.nGates + g] = values[radial[r]! * from.nGates + gate[g]!]!;
      const what = `${grid.nRadials} x ${grid.nGates}`;
      same(resample(values, from, grid), grid === from ? values : want, what);
      same(valuesOn(from, grid, 0.3), grid === from ? values : want, what);
    }
  });
});
