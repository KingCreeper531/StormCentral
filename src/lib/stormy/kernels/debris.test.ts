import { afterEach, expect, it } from "vitest";
import { ptdsField } from "@/lib/pro/nexrad/tds";
import { useEngine as run } from "../runtime";
import { ptdsAt } from "./reference/debris";
import { dice, same } from "./reference/sweeps";

afterEach(() => run());

it("gives every gate the probability the TypeScript gave it", () => {
  const x = dice(1);
  // Values around the corners of the ramps, exactly on them, far off and missing.
  const field = (corners: number[]) =>
    Float32Array.from({ length: 70_000 }, () => {
      const c = corners[Math.floor(x() * corners.length)]!;
      const kind = x();
      return kind < 0.1 ? NaN : kind < 0.3 ? c : kind < 0.35 ? -0 : c + (x() - 0.5) * (kind < 0.9 ? 2 : 200);
    });
  const ref = field([25, 30, 35]);
  const cc = field([0, 0.2, 0.85, 0.92]);
  const zdr = field([-3.5, -2, 1.5, 2.5]);
  const nrot = field([-1.5, -0.5, 0.5, 1.5]);
  const sw = field([4, 8]);
  for (const [n, w] of [[nrot, sw], [nrot, null], [null, sw], [null, null]] as const) {
    const want = Float32Array.from(cc, (_, i) => ptdsAt(ref[i]!, cc[i]!, zdr[i]!, n?.[i], w?.[i]));
    for (const engine of ["wasm", "js"] as const) {
      run(engine);
      same(ptdsField(ref, cc, zdr, n, w), want, engine);
      same(ptdsField(ref.subarray(0, 5), cc.subarray(0, 5), zdr.subarray(0, 5), n, w), want.subarray(0, 5), `five, ${engine}`);
    }
  }
  expect(ptdsField(ref.subarray(0, 0), cc.subarray(0, 0), zdr.subarray(0, 0), null, null)).toEqual(new Float32Array(0));
});
