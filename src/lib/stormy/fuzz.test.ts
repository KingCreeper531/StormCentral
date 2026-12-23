import { expect, it } from "vitest";
import { randomProgram } from "./fuzz";
import { make } from "./testing";

const N = 64;
const SPECIAL = [NaN, -0, 0, Infinity, -Infinity, 1e-40, 3.5, -2.5, 0.5, -0.5];
const bits = (x: unknown) => JSON.stringify(x, (_, v: unknown) => (typeof v === "number" ? (Object.is(v, -0) ? "-0" : String(v)) : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v));

function inputs(seed: number) {
  let r = seed;
  const x = () => ((r = Math.imul(r, 1103515245) + 12345) >>> 8) / 16777216;
  const decimals = () => Array.from({ length: 4 * N }, () => (x() < 0.2 ? SPECIAL[Math.floor(x() * SPECIAL.length)]! : (x() - 0.5) * 10 ** Math.floor(x() * 6)));
  const whole = (f: () => number) => Array.from({ length: 4 * N }, f);
  return [Float32Array.from(decimals()), Float64Array.from(decimals()), Int32Array.from(whole(() => (x() < 0.2 ? -2147483648 : (x() - 0.5) * 2 ** Math.floor(x() * 33)))), Uint8Array.from(whole(() => x() * 256)), Int16Array.from(whole(() => (x() - 0.5) * 65536))];
}

it("random programs give the same answers as JavaScript, bit for bit", { timeout: 60_000 }, () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { stormy, js } = randomProgram(seed, seed % 4 === 0);
    const reference = new Function(js)() as (...a: unknown[]) => unknown;
    const programs = [make(stormy), make(stormy, { checked: true })];
    for (const [lo, n] of [[0, 61], [3, 8], [2, 3], [0, 0]]) {
      const run = (f: (...a: unknown[]) => unknown) => {
        const out = [new Float32Array(N), new Float64Array(N), new Int32Array(N), new Uint8Array(N), new Uint8Array(4 * N)];
        return bits([f(...inputs(seed + n!), ...out, lo, n, 0.7, 13), ...out]);
      };
      const want = run(reference);
      for (const p of programs) for (const engine of ["wasm", "js"] as const) expect(p.run((s) => run((...a) => s.go!(...a)), engine), `seed ${seed}, ${lo} to ${n}, ${engine}\n${stormy}`).toBe(want);
    }
  }
});
