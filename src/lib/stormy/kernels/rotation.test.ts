import { describe, expect, it } from "vitest";
import { clockwise } from "@/lib/pro/nexrad/dealias";
import { azimuthalShear, median3x3, nrotField, patchHalf } from "@/lib/pro/nexrad/nrot";
import { gateValues } from "@/lib/pro/nexrad/polar";
import { useEngine as run } from "../runtime";
import * as before from "./reference/nrot";
import { MESSES, messySweep, same } from "./reference/sweeps";

/** Both engines by name, so that a crash in one isn't hidden by the other. */
const ENGINES = ["wasm", "js"] as const;

describe("rotation", () => {
  it("is bit for bit what the TypeScript worked out", { timeout: 60_000 }, () => {
    MESSES.forEach((mess, seed) => {
      const s = messySweep(seed + 1, mess);
      const { prev, next } = clockwise(s);
      const v = gateValues(s, 1 / 1.943844);
      const calm = before.median3x3(v, s.nRadials, s.nGates, prev, next);
      const nrot = before.nrotField(s);
      const shears = [1, 2, 4].map((half) => before.azimuthalShear(calm, s, half));
      for (const engine of ENGINES) {
        run(engine);
        const what = `${engine}, sweep ${seed}`;
        same(median3x3(v, s.nRadials, s.nGates, prev, next), calm, `the median, ${what}`);
        [1, 2, 4].forEach((half, i) => same(azimuthalShear(calm, s, half), shears[i]!, `the shear over ${half}, ${what}`));
        same(nrotField(s), nrot, `NROT, ${what}`);
      }
      run();
      expect(patchHalf(s)).toBe(s.azWidth[0]! <= 0.75 ? 4 : 2);
    });
  });

  it("copes with radials that point nowhere, as the TypeScript did", { timeout: 60_000 }, () => {
    [-400, -0.5, 1e9, NaN].forEach((bad, k) => {
      const s = messySweep(80 + k, MESSES[k % 2 ? 7 : 0]!);
      for (let r = k; r < s.nRadials; r += k % 2 ? 97 : 29) s.azStart[r] = bad;
      const nrot = before.nrotField(s);
      for (const engine of ENGINES) {
        run(engine);
        same(nrotField(s), nrot, `an azimuth of ${bad}, ${engine}`);
      }
      run();
    });
  });
});
