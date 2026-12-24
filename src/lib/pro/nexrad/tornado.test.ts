import { describe, expect, it } from "vitest";
import { dealiasSweep, unfoldSweep } from "./dealias";
import type { Sweep } from "./sweep";
import { readVolume } from "./test-volumes";

const KT = 1.943844;

/**
 * Pilger, Nebraska, June 16, 2014 (EF4), 60 miles from KOAX, volume 21:09 UTC, 0.5 degrees. The debris lofted by the
 * tornado (low correlation in strong echo) is at azimuth 320.3, 95.8 km. Along the radials just before it the radar
 * measured -12 -21 -28 -24 -22 -20 -22 m/s: the side that blows toward the radar.
 */
describe.each([["the older method", dealiasSweep], ["the volume's method on one tilt", unfoldSweep]])("a violent tornado with %s", (_, unfold) => {
  const raw = readVolume("pilger")[0]!;
  const out = unfold(raw);
  const at = (s: Sweep, r: number, g: number) => s.table[s.data[r * s.nGates + g]!]! / KT;

  it("keeps the side that blows toward the radar", () => {
    let toward = 0, turned = 0;
    for (let r = 0; r < raw.nRadials; r++) {
      if (raw.azStart[r]! < 318.4 || raw.azStart[r]! > 320.4) continue;
      for (let g = Math.ceil((95 - raw.firstGateKm) / raw.gateKm); raw.firstGateKm + g * raw.gateKm <= 96.4; g++) {
        if (!(at(raw, r, g) < -15)) continue;
        toward++;
        if (at(out, r, g) > 0) turned++;
      }
    }
    expect(toward).toBeGreaterThan(12);
    expect(turned).toBe(0);
  });

  it("keeps the strongest rotation where the debris is", () => {
    let most = 0;
    for (let r = 0; r + 1 < raw.nRadials; r++)
      for (let g = 1; g + 1 < raw.nGates; g++) {
        const km = raw.firstGateKm + g * raw.gateKm;
        const turn = (raw.azStart[r]! + 0.25 - 320.3) * (Math.PI / 180) * km;
        if (Math.hypot(km - 95.8, turn) > 1.6) continue;
        const steps = [-1, 0, 1].map((d) => at(out, r + 1, g + d) - at(out, r, g + d)).sort((a, b) => a - b);
        if (steps[1]! > most) most = steps[1]!;
      }
    expect(most).toBeGreaterThan(45);
  });
});
