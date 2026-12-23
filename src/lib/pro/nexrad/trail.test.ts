import { describe, expect, it } from "vitest";
import { dice, madeUpVolume, same } from "@/lib/stormy/kernels/volume.fixture";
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

describe("max value trails", () => {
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
      const now = maxTrails(scans, signed);
      same(now, trails(scans, signed), `set ${n}`);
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
    expect(say(() => maxTrails(scans, false))).toBe(say(() => trails(scans, false)));
    const above = scans.map((s) => ({ ...s, table: s.table.map((v) => Math.abs(v)) }));
    same(maxTrails(above, true), trails(above, true));
  });
});
