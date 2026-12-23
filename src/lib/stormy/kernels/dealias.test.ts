import { afterEach, describe, expect, it } from "vitest";
import { dealiasSweep, velocityFolds } from "@/lib/pro/nexrad/dealias";
import type { Sweep } from "@/lib/pro/nexrad/sweep";
import { useEngine as run } from "../runtime";
import * as before from "./reference/dealias";
import { MESSES, messySweep, same } from "./reference/sweeps";

/** Both engines by name, so that a crash in one isn't hidden by the other. */
const ENGINES = ["wasm", "js"] as const;
afterEach(() => run());

function check(s: Sweep, what: string) {
  const folds = before.velocityFolds(s);
  const sweep = before.dealiasSweep(s);
  for (const engine of ENGINES) {
    run(engine);
    const got = velocityFolds(s);
    if (folds) same(got!, folds, `the folds, ${engine}, ${what}`);
    else expect(got).toBeNull();
    const unfolded = dealiasSweep(s);
    expect(unfolded === s, what).toBe(sweep === s);
    expect(unfolded.data.constructor).toBe(sweep.data.constructor);
    same(unfolded.data, sweep.data, `the levels, ${engine}, ${what}`);
    same(unfolded.table, sweep.table, `the scale, ${engine}, ${what}`);
  }
  return folds?.some((x) => x) ?? false;
}

describe("dealiasing", () => {
  it("finds the folds the TypeScript found, on every kind of sweep", { timeout: 120_000 }, () => {
    const folded = MESSES.map((mess, k) => [1, 2, 3].map((n) => check(messySweep(100 * n + k, mess), `sweep ${k}, ${n}`)).some((x) => x));
    // The big ones do have folds to find.
    expect(folded.slice(0, 9)).toEqual(Array(9).fill(true));
  });

  it("leaves a sweep alone without Nyquist velocities, winds or a scale", () => {
    const s = messySweep(7, { radials: 30, width: 1, gates: 40 });
    check({ ...s, nyquist: undefined }, "none");
    check({ ...s, nyquist: new Float32Array(30) }, "all zero");
    check({ ...s, nyquist: new Float32Array(30).fill(NaN) }, "not numbers");
    check({ ...s, nyquist: new Float32Array(29).fill(50) }, "one too few");
    check({ ...s, data: new Uint8Array(1200) }, "empty");
    check({ ...s, data: new Uint8Array(1200).fill(1) }, "range folded");
    check({ ...s, table: s.table.slice(0, 100) }, "levels past the scale");
    check({ ...s, table: new Float32Array(256).fill(NaN) }, "no scale");
  });
});
