import { afterEach, describe, expect, it, vi } from "vitest";
import { StormyStop, useEngine, type Program } from "./runtime";
import { make, type Loose } from "./testing";

const DOUBLE = "export fn double(a: [f32], out to: [f32]) { each i in 0..a.length { to[i] = a[i] * 2.0 } }";
const doubled = (p: Program<Loose>, engine?: "js" | "wasm") =>
  p.run((s) => {
    const to = new Float32Array(5);
    s.double!(Float32Array.of(1, 2, 3, 4, 5), to);
    return Array.from(to);
  }, engine);

describe("the loader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    useEngine();
  });

  it("uses WebAssembly where it can", () => {
    const p = make(DOUBLE);
    expect(p.engine()).toBe("wasm");
    expect(doubled(p)).toEqual([2, 4, 6, 8, 10]);
  });

  it("uses plain JavaScript where WebAssembly is missing, blocked or has no SIMD", () => {
    vi.stubGlobal("WebAssembly", undefined);
    const missing = make(DOUBLE);
    expect(doubled(missing)).toEqual([2, 4, 6, 8, 10]);
    expect(missing.engine()).toBe("js");
    vi.stubGlobal("WebAssembly", {
      Module: class {
        constructor() {
          throw new Error("Refused to compile WebAssembly: unsafe-eval is not allowed");
        }
      },
    });
    const blocked = make(DOUBLE);
    expect(doubled(blocked)).toEqual([2, 4, 6, 8, 10]);
    expect(blocked.engine()).toBe("js");
    expect(() => doubled(blocked, "wasm")).toThrow("no WebAssembly here");
  });

  it("runs the job again in plain JavaScript when WebAssembly gives out", () => {
    // Far too deep for WebAssembly's stack on the first try only.
    const p = make("fn deep(n: i32) -> i32 {\n if n == 0 { return 0 }\n return deep(n - 1) + 1\n}\nexport fn f(n: i32) -> i32 { return deep(n) }");
    let times = 0;
    expect(
      p.run((s) => {
        times++;
        return s.f!(times === 1 ? 100000000 : 10);
      }),
    ).toBe(10);
    expect(times).toBe(2);
    // And WebAssembly is back for the next one.
    expect(p.run((s) => s.f!(20), "wasm")).toBe(20);
  });

  it("doesn't hide a program's own mistakes", () => {
    const p = make("export fn f(a: [f32]) -> f64 { return a[3] }");
    let times = 0;
    expect(() => p.run((s) => (times++, s.f!(new Float32Array(2))))).toThrow(StormyStop);
    expect(times).toBe(1);
    expect(p.run((s) => s.f!(Float32Array.of(0, 0, 0, 9)))).toBe(9);
  });

  it("holds arrays for several calls and brings them back when asked", () => {
    const p = make(DOUBLE);
    for (const engine of ["wasm", "js"] as const) {
      const a = Float32Array.of(1, 2, 3);
      const b = new Float32Array(3);
      p.run((s) => {
        const [x, y] = [s.hold(a), s.hold(b)];
        for (let i = 0; i < 3; i++) {
          s.double!(x, y);
          s.double!(y, x);
        }
        s.read(x);
      }, engine);
      expect(Array.from(a)).toEqual([64, 128, 192]);
    }
  });

  it("sets aside room for an output, empty each time, also after the memory grew", () => {
    const p = make("export fn add(a: [u8], out to: [i32]) -> i32 {\n for i in 0..a.length { to[i] += a[i] }\n return a.length\n}");
    for (const engine of ["wasm", "js", "wasm"] as const) {
      const got = p.run((s) => {
        const to = s.room(Int32Array, 300_000);
        const [n] = [s.add!(Uint8Array.of(1, 2, 3), to), s.add!(new Uint8Array(300_000).fill(4), to)];
        return to.array.slice(0, n as number);
      }, engine);
      expect(Array.from(got)).toEqual([5, 6, 7]);
      expect(got.buffer.byteLength).toBe(12);
    }
  });

  it("goes on in plain JavaScript when there's no memory left to hold an array in", () => {
    const p = make("export fn first(a: [u8]) -> i32 { return a[0] }");
    const grow = vi.spyOn(WebAssembly.Memory.prototype, "grow").mockImplementation(() => {
      throw new RangeError("WebAssembly.Memory.grow(): Maximum memory size exceeded");
    });
    const job = (s: Loose & { hold(a: Uint8Array): unknown }) => s.first!(s.hold(new Uint8Array(5_000_000).fill(7)));
    expect(p.run(job)).toBe(7);
    expect(() => p.run(job, "wasm")).toThrow("Maximum memory size");
    grow.mockRestore();
    expect(p.run(job, "wasm")).toBe(7);
  });

  it("lets go of a memory that grew large, and keeps a small one", () => {
    const made = vi.spyOn(WebAssembly, "Instance");
    const p = make(DOUBLE);
    const run = (n: number) => p.run((s) => s.double!(new Float32Array(n).fill(1), new Float32Array(n)));
    run(10);
    run(10);
    expect(made).toHaveBeenCalledTimes(1);
    run(4_000_000);
    run(10);
    expect(made).toHaveBeenCalledTimes(2);
    made.mockRestore();
  });

  it("lets go of a memory nobody uses for a while, but not of the compiled program", () => {
    vi.useFakeTimers();
    const [made, compiled] = [vi.spyOn(WebAssembly, "Instance"), vi.spyOn(WebAssembly, "Module")];
    const p = make(DOUBLE);
    for (let i = 0; i < 4; i++) {
      doubled(p, "wasm");
      vi.advanceTimersByTime(4000);
    }
    expect(made).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(doubled(p, "wasm")).toEqual([2, 4, 6, 8, 10]);
    expect(made).toHaveBeenCalledTimes(2);
    expect(compiled).toHaveBeenCalledTimes(1);
  });

  it("starts each job from the first state, whatever the last one left", () => {
    const p = make("state n = 5\nexport fn next() -> i32 {\n n += 1\n return n\n}");
    for (const engine of ["wasm", "js", "wasm", "js"] as const) expect(p.run((s) => [s.next!(), s.next!()], engine)).toEqual([6, 7]);
  });

  it("checks what it's given", () => {
    const p = make("export fn f(g: grid[f32], out to: [u8], on: bool, k: i32) -> (i32, bool) {\n to[0] = 1\n return k + g.rows, not on\n}");
    const g = { data: new Float32Array(6), rows: 2, cols: 3 };
    for (const engine of ["wasm", "js"] as const) {
      const f = (...args: unknown[]) => p.run((s) => s.f!(...args), engine);
      expect(f(g, new Uint8ClampedArray(1), true, 3.9)).toEqual([5, false]);
      expect(() => f({ ...g, rows: 3 }, new Uint8Array(1), true, 3)).toThrow("test.f: g is too short");
      expect(() => f({ ...g, rows: 1.5 }, new Uint8Array(1), true, 3)).toThrow("whole number");
      expect(() => f({ ...g, rows: -1 }, new Uint8Array(1), true, 3)).toThrow("whole number");
      expect(() => f({ ...g, data: new Float64Array(6) }, new Uint8Array(1), true, 3)).toThrow("g should be a Float32Array");
      expect(() => f(g, new Uint8Array(g.data.buffer), true, 3)).toThrow("can't be the same array");
      expect(() => f(g, new Uint8Array(0), true, 3)).toThrow("outside the array");
    }
  });
});
