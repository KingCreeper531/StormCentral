import { describe, expect, it } from "vitest";
import { healthyScans } from "@/hooks/use-nowcast";
import { groundOnScreen, notForEstimate, scansToLook, sickByNow } from "@/hooks/use-sick-radar";
import type { Sweep } from "../pro/nexrad/sweep";
import { readingGrid } from "./reading";
import type { RadarFrame } from "./frames";
import { motionPair } from "./nowcast-view";
import { aloneKm2, enlarged, isSick, onGrid, scanFiles, SICK_KM2, strongKm2 } from "./sick-radar";

/** A lowest scan whose values depend on the direction (degrees) and the distance (km). */
function sweep(value: (az: number, km: number) => number, gateKm = 0.25): Sweep {
  const [nRadials, nGates] = [720, 200 / gateKm];
  // Level 0: nothing; the others stand for hundredths.
  const levels: number[] = [NaN];
  const known = new Map<number, number>();
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++)
    for (let g = 0; g < nGates; g++) {
      const v = value(r / 2, (g + 0.5) * gateKm);
      if (Number.isNaN(v)) continue;
      if (!known.has(v)) known.set(v, levels.push(v) - 1);
      data[r * nGates + g] = known.get(v)!;
    }
  return { lat: 39.5, lon: -121.6, heightM: 53, time: 0, elevation: 0.5, nRadials, nGates, firstGateKm: gateKm / 2, gateKm, azStart: Float32Array.from({ length: nRadials }, (_, i) => i / 2), azWidth: new Float32Array(nRadials).fill(0.5), data, table: Float32Array.from(levels), special: [] };
}

describe("a radar that shows the ground", () => {
  const hills = sweep((az, km) => (az < 90 && km < 100 ? 50 : NaN));

  it("is known by strong echo unlike any rain over a large area", () => {
    expect(isSick(hills, sweep(() => 0.5))).toBe(true);
    // Where there's no correlation at all it isn't rain either.
    expect(isSick(hills, sweep(() => NaN))).toBe(true);
  });

  it("isn't one with storms, hail or melting snow in its picture", () => {
    expect(isSick(hills, sweep(() => 0.98))).toBe(false);
    expect(isSick(hills, sweep(() => 0.82))).toBe(false);
  });

  it("isn't one that sees the ground, birds or a wind farm in a part of its picture, or right beside it", () => {
    expect(isSick(sweep((az, km) => (az < 90 && km < 40 ? 50 : NaN)), sweep(() => 0.5))).toBe(false);
    expect(isSick(sweep((_, km) => (km < 9.5 ? 60 : NaN)), sweep(() => 0.5))).toBe(false);
    // Large, but with three times as much rain around it.
    expect(isSick(sweep(() => 45), sweep((az) => (az < 90 ? 0.5 : 0.99)))).toBe(false);
  });
});

describe("one radar's picture beside the national map", () => {
  const w = 320;
  const map = (value: (x: number, y: number) => number) => Float32Array.from({ length: w * w }, (_, i) => value(i % w, Math.floor(i / w)));
  const east = map((x, y) => (x >= 200 && y >= 100 && y < 200 ? 45 : 15));

  it("counts strong echo between 10 and 150 km from the radar", () => {
    expect(strongKm2(map(() => 34.5), w)).toBe(0);
    expect(strongKm2(map(() => 35), w)).toBeCloseTo(Math.PI * (150 ** 2 - 10 ** 2), -3);
    expect(strongKm2(map((x, y) => (Math.hypot(x - 160, y - 160) < 9 ? 60 : NaN)), w)).toBe(0);
  });

  it("reads the scan itself on the same grid as the pictures", () => {
    const scan = onGrid(sweep((az, km) => (az < 90 && km < 100 ? 50 : NaN)), readingGrid(39.5, -121.6));
    // Northeast of the radar: up is north, right is east.
    expect([scan[110 * w + 210], scan[210 * w + 210], scan[110 * w + 110]]).toEqual([50, NaN, NaN]);
    expect(strongKm2(scan, w)).toBeGreaterThan(7000);
    expect(strongKm2(scan, w)).toBeLessThan(8600);
  });

  it("makes a small picture a pixel per kilometer again", () => {
    const small = Float32Array.from({ length: 160 * 160 }, (_, i) => (i === 160 + 3 ? 40 : 0));
    expect([...enlarged(small, w).entries()].flatMap(([i, v]) => (v ? [[i % w, Math.floor(i / w)]] : []))).toEqual([[6, 2], [7, 2], [6, 3], [7, 3]]);
  });

  it("counts what the national map doesn't have, a few kilometers beside it too", () => {
    const nothing = map(() => NaN);
    expect(aloneKm2(east, nothing, w)).toBe(strongKm2(east, w));
    expect(aloneKm2(east, nothing, w)).toBeGreaterThan(SICK_KM2);
    expect(aloneKm2(east, east, w)).toBe(0);
    // Faint echo there is as good as none; the storm a few minutes further on is the same storm.
    expect(aloneKm2(east, map(() => 15), w)).toBe(strongKm2(east, w));
    expect(aloneKm2(east, map((x, y) => (x >= 204 && y >= 100 && y < 200 ? 40 : NaN)), w)).toBe(0);
  });
});

it("asks for the radar's scans of the hour", () => {
  expect(scanFiles("KBBX", Date.UTC(2026, 3, 15, 5, 17, 42))).toBe("BBX_N0B_2026_04_15_05");
});

describe("the line about it", () => {
  const times = [1, 2, 3, 4];
  const sick = new Map([[1, false], [2, true], [3, true], [4, false]]);
  it("goes by the scan the loop stands on", () => {
    expect(groundOnScreen(sick, times, false, 4)).toBeNull();
    expect(groundOnScreen(sick, times, false, 3)).toBe("now");
    expect(groundOnScreen(sick, times, false, undefined)).toBeNull();
  });
  it("stays while a loop with such a scan plays", () => {
    expect(groundOnScreen(sick, [1, 2, 3], true, 1)).toBe("past");
    expect(groundOnScreen(new Map([[1, false], [2, true]]), [1, 2, 3], true, 1)).toBe("now");
    expect(groundOnScreen(sick, [4, 5], true, 4)).toBeNull();
  });
  it("speaks only of the older pictures once the radar is well again: the storm in the new ones is real", () => {
    expect(groundOnScreen(sick, times, true, 4)).toBe("past");
    // Sick again: about what it shows now.
    expect(groundOnScreen(new Map([...sick, [5, true]]), [...times, 5], true, 4)).toBe("now");
  });
  it("takes the estimate away while the newest scan anybody has looked at is such a one", () => {
    expect(sickByNow(sick)).toBe(false);
    expect(sickByNow(new Map([[1, false], [3, true], [2, false]]))).toBe(true);
    expect(sickByNow(new Map())).toBe(false);
    // Whatever scans the loop keeps: 36 was well, though the list that came with 38 still has 30 and no longer 36.
    expect(sickByNow(new Map([[30, true], [33, true], [36, false]]))).toBe(false);
  });
  it("looks at two scans where data is saved, and that's enough for the estimate when the page opens", () => {
    const at = (...min: number[]) => min.map((m) => m * 60_000);
    const times = at(0, 6, 12, 18, 24);
    expect(scansToLook(times, new Map(), false)).toEqual(at(24, 18, 12, 6, 0));
    const looked = scansToLook(times, new Map(), true);
    expect(looked).toEqual(at(24, 6));
    const well = new Map(looked.map((t) => [t, false]));
    const out = new Set(notForEstimate(well, times, true));
    expect(motionPair(healthyScans(times.map((time) => ({ time }) as RadarFrame), out))?.map((f) => f.time)).toEqual(at(6, 24));
    // From then on each new one alone, and an older one again only when none is known to be well.
    expect(scansToLook(at(6, 12, 18, 24, 30), well, true)).toEqual(at(30));
    expect(scansToLook(at(6, 12, 18, 24, 30), new Map([[at(24)[0]!, true]]), true)).toEqual(at(30, 12));
  });
  it("makes no estimate from such a one, nor, where data is saved, from an older one nobody has looked at", () => {
    expect(notForEstimate(sick, [1, 2, 3, 4], false)).toEqual([...sick].filter(([, is]) => is).map(([time]) => time));
    expect(notForEstimate(new Map([[36, false]]), [24, 30, 36], true)).toEqual([24, 30]);
    // The next one that's well makes two.
    expect(notForEstimate(new Map([[36, false], [42, false]]), [24, 30, 36, 42], true)).toEqual([24, 30]);
    // One that has just come in isn't left out: it changes nothing until it's looked at.
    expect(notForEstimate(new Map([[36, false]]), [30, 36, 42], true)).toEqual([30]);
  });
});
