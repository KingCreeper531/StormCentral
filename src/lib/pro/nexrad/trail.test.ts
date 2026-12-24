import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dice, madeUpVolume, same } from "@/lib/stormy/kernels/volume.fixture";
import { useEngine as run } from "@/lib/stormy/runtime";
import { dealiasSweep } from "./dealias";
import { parseLevel2 } from "./level2";
import { parseLevel3 } from "./level3";
import { nrotField, nrotSweep } from "./nrot";
import { encodeSweep, gateValues, resample } from "./polar";
import type { Sweep } from "./sweep";
import { gateAt, polarSweep } from "./test-sweeps";
import { maxTrails } from "./trail";

/** The trails as they were made in plain TypeScript, value by value. */
function trails(sweeps: readonly Sweep[], signed: boolean): Sweep[] {
  // Keep `b` over `a`: the larger, or (signed) the larger in magnitude. NaN is no data.
  const keepMax = (a: number, b: number) => (a !== a ? b : b !== b ? a : signed ? (Math.abs(b) > Math.abs(a) ? b : a) : b > a ? b : a);
  const grid = sweeps[0]!;
  const step = grid.table[3]! - grid.table[2]! || 1;
  let acc: Float32Array | null = null;
  return sweeps.map((sweep) => {
    const v = gateValues(sweep);
    if (!acc) acc = v;
    else {
      const on = resample(v, sweep, grid);
      for (let i = 0; i < acc.length; i++) acc[i] = keepMax(acc[i]!, on[i]!);
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of acc) {
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    if (!(lo <= hi)) lo = hi = 0;
    return encodeSweep({ ...grid, time: sweep.time }, acc, Math.floor(lo / step) * step, hi, step);
  });
}

/** Both ways of running them give the trails worked out value by value. */
function check(scans: readonly Sweep[], signed: boolean, what: string): Sweep[] {
  const want = trails(scans, signed);
  for (const engine of ["wasm", "js"] as const) {
    run(engine);
    same(maxTrails(scans, signed), want, `${what}, ${engine}`);
  }
  run();
  return want;
}
const file = (name: string) => new Uint8Array(readFileSync(join(__dirname, "__fixtures__", name)));
/** The scan later on: everything has moved, and its radials start elsewhere. */
function later(s: Sweep, k: number): Sweep {
  const { nRadials, nGates } = s;
  const data = s.data.slice().fill(0);
  for (let r = 0; r < nRadials; r++)
    for (let g = 0; g + 7 * k < nGates; g++) data[((r + 3 * k) % nRadials) * nGates + g] = s.data[r * nGates + g + 7 * k]!;
  return { ...s, time: s.time + k, data, azStart: s.azStart.map((a) => (a + 0.37 * k) % 360) };
}

describe("max value trails", () => {
  afterEach(() => run());

  it("leaves a track of a moving couplet, signs kept", () => {
    // Velocity (kt): an inbound/outbound pair moving 10 km north each volume, along the 90° radial.
    const volume = (k: number) =>
      polarSweep((a, km) => {
        const d = km - (30 + 10 * k);
        if (Math.abs(d) > 2) return 0;
        return a > 89.5 && a < 90 ? -40 - k : a >= 90 && a < 90.5 ? 30 + k : 0;
      }, -100, 100, 0.5, { gates: 300 });
    const out = maxTrails([0, 1, 2].map(volume), true);
    const v = gateValues(out[2]!);
    // Every position the couplet passed keeps its extreme, inbound negative and outbound positive.
    for (const k of [0, 1, 2]) {
      expect(v[gateAt(out[2]!, 89.75, 30 + 10 * k)]).toBeCloseTo(-40 - k, 1);
      expect(v[gateAt(out[2]!, 90.25, 30 + 10 * k)]).toBeCloseTo(30 + k, 1);
    }
    // The first volume's trail is only itself.
    expect(gateValues(out[0]!)[gateAt(out[0]!, 89.75, 40)]).toBe(0);
  });

  it("takes the plain maximum for unsigned products, on the first volume's gates", () => {
    const a = polarSweep((az) => (az < 180 ? 50 : 10), -30, 90, 0.5, { gates: 50 });
    // The next scan's radials start a quarter-degree later.
    const b = polarSweep((az) => (az < 180 ? 20 : 60), -30, 90, 0.5, { gates: 50, start: 0.25 });
    const [, t] = maxTrails([a, b], false);
    const v = gateValues(t!);
    expect(t!.azStart[0]).toBe(0);
    expect(v[gateAt(t!, 90.25, 10)]).toBe(50);
    expect(v[gateAt(t!, 270.25, 10)]).toBe(60);
  });

  it("gives the ones worked out value by value, bit for bit, whatever the scans look like", () => {
    const d = dice(1);
    let echo = 0;
    for (let n = 0; n < 24; n++) {
      const signed = n % 2 > 0;
      // The same place scanned a few times: other radials, other gates, levels missing, one or two bytes, empty scans.
      const scans = Array.from({ length: d.pick([1, 2, 4]) }, (_, i) => {
        const s = madeUpVolume(n * 10 + (d.chance(0.3) ? 0 : i), { wind: signed, wide: d.chance(0.3), elevations: [0.5], radials: d.pick([200, 200, 70, 0]), scale: d.pick([2, 2, 4]), gateKm: d.pick([0.5, 0.5, 0.25]) })[0]!;
        return { ...s, time: i, table: d.chance(0.2) ? s.table.slice(0, 200) : s.table, special: d.pick([[], [{ level: 1, label: "RF" }], [{ level: 90, label: "ND" }]]) };
      });
      const now = check(scans, signed, `set ${n}`);
      for (const l of now.at(-1)!.data) if (l > 1) echo++;
    }
    expect(echo).toBeGreaterThan(50_000);
  });

  it("fails the same way when no value is a number people can use", () => {
    const scans = madeUpVolume(3, { scale: 0, elevations: [0.5, 0.5] });
    const say = (f: () => unknown) => {
      try {
        f();
        return "fine";
      } catch (e) {
        return String(e);
      }
    };
    const above = scans.map((s) => ({ ...s, table: s.table.map((v) => Math.abs(v)) }));
    const [want, fine] = [say(() => trails(scans, false)), trails(above, true)];
    for (const engine of ["wasm", "js"] as const) {
      run(engine);
      expect(say(() => maxTrails(scans, false))).toBe(want);
      same(maxTrails(above, true), fine);
    }
  });

  it("gives the same from real scans: rain, wind as sent and unfolded, rotation, and what the pulses had in common", () => {
    const loop = (s: Sweep) => [0, 1, 2, 3].map((k) => later(s, k));
    const l2 = (moment: "REF" | "VEL" | "RHO" | "ZDR") => (parseLevel2(file("KTLX_cut1_V06"), moment, 0.5) as { sweep: Sweep }).sweep;
    check(loop(l2("REF")), false, "rain");
    check(loop(l2("RHO")), false, "correlation");
    check(loop(l2("ZDR")), false, "ZDR");
    const wind = loop(l2("VEL"));
    check(wind, true, "wind");
    const unfolded = wind.map(dealiasSweep);
    check(unfolded, true, "unfolded wind");
    check(unfolded.map((s) => nrotSweep(s, nrotField(s))), true, "rotation");
    check(loop(parseLevel3(file("TLX_N1G_2026_10_19_15_52_10")) as Sweep), true, "Level III wind");
    check(loop(parseLevel3(file("TLX_N0C_2026_10_19_15_52_10")) as Sweep), false, "Level III correlation");
  });

  it("gives the same where 0 lies halfway between two levels, and rounding takes neighbors different ways", () => {
    for (const [step, zero] of [[0.7, 60.5], [1 / 300, 128.5], [0.05, 64.5]] as const) {
      const table = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : (l - zero) * step));
      const scans = [0, 1].map((k): Sweep => ({ lat: 35, lon: -97, heightM: 400, time: k, elevation: 0.5, nRadials: 8, nGates: 256, firstGateKm: 2, gateKm: 0.25, azStart: Float32Array.from({ length: 8 }, (_, r) => r * 45), azWidth: new Float32Array(8).fill(45), data: Uint8Array.from({ length: 2048 }, (_, i) => (k ? (i * 7) % 256 : i % 256)), table, special: [] }));
      const [first] = check(scans, false, `${step} from ${zero}`);
      // Two levels in a row became one, or one was left out.
      const became = [...first!.data.subarray(2, 256)];
      expect(became.every((l, i) => l === i + 2)).toBe(false);
      check(scans, true, `${step} from ${zero}, signed`);
    }
  });

  it("doesn't make an array for every gate where rounding takes neighbors different ways", () => {
    // Evenly spaced by 0.7 with 0 halfway between levels 60 and 61, as in the test before this one.
    const table = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : (l - 60.5) * 0.7));
    const scan = { ...polarSweep(() => 0, 0, 1, 0.5, { radials: 8, gates: 256 }), data: Uint8Array.from({ length: 2048 }, (_, i) => i % 256), table, special: [] };
    let made = 0;
    vi.stubGlobal("Uint8Array", new Proxy(Uint8Array, { construct: (kind, args) => (made++, Reflect.construct(kind, args)) }));
    run("wasm");
    try {
      maxTrails([scan], false);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(made).toBeLessThan(50);
  });

  it("gives the same whatever the levels stand for", () => {
    const d = dice(4);
    for (let n = 0; n < 60; n++) {
      const signed = n % 2 > 0;
      const wide = d.chance(0.2);
      const size = wide ? d.pick([300, 900, 40_000]) : d.pick([5, 60, 256]);
      const step = d.pick([0.5, 1, 1 / 300, 0.0625, 0.7]);
      const first = d.pick([2, 2, 1, 10]);
      // Evenly spaced from anywhere, with 0 on a level, between two or outside; now and then uneven, falling, or with a hole.
      const zero = d.pick([0, 128, 129, 64.5, 60.5, 128.25, -60.5]);
      const kind = d.next();
      const table = Float32Array.from({ length: size }, (_, l) => (l < first ? NaN : kind < 0.7 ? (l - zero) * step : kind < 0.8 ? Math.exp((l - 40) / 60) : kind < 0.9 ? (zero - l) * step : Math.sin(l) * 40));
      const special = d.pick([[], [], [{ level: 1, label: "RF" }], [{ level: Math.floor(size / 2), label: "ND" }]]);
      const [nRadials, nGates] = [d.pick([1, 90, 360]), d.pick([1, 15, 16, 100, 333])];
      const scans = Array.from({ length: d.pick([1, 3, 5]) }, (_, k): Sweep => {
        const gates = d.chance(0.2) ? nGates + 9 : nGates;
        const start = d.pick([0, 0, 0.5]);
        const from = Math.floor(d.next() * size);
        const reach = d.pick([2, 40, 65_536]);
        const data = new (wide ? Uint16Array : Uint8Array)(nRadials * gates).map(() => (d.chance(0.6) ? 0 : (from + Math.floor(d.next() * reach)) % (d.chance(0.01) ? 65_536 : size)));
        return { lat: 35, lon: -97, heightM: 400, time: k, elevation: 0.5, nRadials, nGates: gates, firstGateKm: d.chance(0.8) ? 2 : d.pick([1.5, 4, 5000]), gateKm: d.chance(0.95) ? 0.25 : 0.5, azStart: Float32Array.from({ length: nRadials }, (_, r) => ((r + start) * 360) / nRadials), azWidth: new Float32Array(nRadials).fill(360 / nRadials), data, table: k && d.chance(0.1) ? table.map((v) => v + step) : table, special };
      });
      check(scans, signed, `set ${n}`);
    }
  });
});
