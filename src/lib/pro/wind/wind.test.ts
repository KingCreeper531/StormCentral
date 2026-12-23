import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { destination } from "@/lib/geo";
import { same } from "@/lib/stormy/kernels/reference/sweeps";
import { useEngine as run } from "@/lib/stormy/runtime";
import { polarSweep, xyOf } from "../nexrad/test-sweeps";
import { scanStorm, windAt, type Scan } from "./made-storm";
import { agreed, motionFromEcho } from "./motion";
import { ACROSS, HALF_KM, LEVELS, measuredWinds, NODES, RISE_KM, seenBy, seenByBoth, solveWind, STEP_KM, together, type Wind, type WindFrame } from "./solve";
import { rotationOf, stormWind, windShells, type WindRequest } from "./storm-wind";

const center = { lat: 32.5, lon: -85.3 };
const at = Date.UTC(2019, 2, 3, 20, 5);
const motion = { east: 20, north: 6 };
const frame: WindFrame = { center, groundKm: 0, at, motion };
const placeOf = (n: number) => [(n % ACROSS) * STEP_KM - HALF_KM, (Math.floor(n / ACROSS) % ACROSS) * STEP_KM - HALF_KM, Math.floor(n / ACROSS / ACROSS) * RISE_KM] as const;

/** How well two lists go together, -1 to 1. */
function match(a: number[], b: number[]) {
  const mean = (l: number[]) => l.reduce((p, q) => p + q, 0) / l.length;
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => {
    ab += (x - ma) * (b[i]! - mb);
    aa += (x - ma) ** 2;
    bb += (b[i]! - mb) ** 2;
  });
  return ab / Math.sqrt(aa * bb);
}

/** The made-up storm against what was found, at one height, where both radars saw. */
function compare(wind: Wind, seen: Uint8Array, km: number) {
  const lists = [0, 1, 2].map(() => [[], []] as [number[], number[]]);
  let [most, found] = [{ w: -Infinity, x: 0, y: 0 }, { w: -Infinity, x: 0, y: 0 }];
  for (let n = 0; n < NODES; n++) {
    const [x, y, z] = placeOf(n);
    if (Math.abs(z - km) > 0.01 || !seen[n]) continue;
    const truth = windAt(x, y, z);
    const got = [wind.east[n]!, wind.north[n]!, wind.up[n]!];
    lists.forEach(([a, b], c) => {
      a.push(truth[c]!);
      b.push(got[c]!);
    });
    if (truth[2] > most.w) most = { w: truth[2], x, y };
    if (got[2]! > found.w) found = { w: got[2]!, x, y };
  }
  const [east, north, up] = lists.map(([a, b]) => match(a, b)) as [number, number, number];
  return { east, north, up, most, found, apart: Math.hypot(most.x - found.x, most.y - found.y), n: lists[0]![0].length };
}

let west: Scan, south: Scan;
beforeAll(() => {
  // Two radars 75 km away, at a right angle; their scans start a minute and a half apart.
  west = scanStorm(center, 270, 75, at, at - 150_000, motion, 1);
  south = scanStorm(center, 180, 75, at, at - 60_000, motion, 2);
}, 60_000);
afterEach(() => run());

const winds = (s: Scan, f = frame) => measuredWinds(s.vel, s.ref, f);
const seenOf = (f = frame) => seenByBoth({ seen: seenBy(winds(west, f), west.km), radar: west.radar }, { seen: seenBy(winds(south, f), south.km), radar: south.radar }, center);

describe("the wind inside a storm from two radars", () => {
  it("keeps the made-up storm's mass", () => {
    const h = 0.01;
    for (const [x, y, z] of [[1, 2, 3], [-6, 5, 7], [8, -6, 1.5], [0, 0, 12]] as const) {
      const air = (dx: number, dy: number, dz: number, c: 0 | 1 | 2) => windAt(x + dx, y + dy, z + dz)[c] * Math.exp(-(z + dz) / 9.5);
      const leaving = (air(h, 0, 0, 0) - air(-h, 0, 0, 0) + air(0, h, 0, 1) - air(0, -h, 0, 1) + air(0, 0, h, 2) - air(0, 0, -h, 2)) / (2 * h);
      expect(Math.abs(leaving)).toBeLessThan(1e-3);
    }
  });

  it("finds the made-up storm's rising air", { timeout: 60_000 }, () => {
    const wind = solveWind(together(winds(west), winds(south)));
    const low = compare(wind, seenOf(), 3);
    expect(low.n).toBeGreaterThan(1500);
    expect(low.east).toBeGreaterThan(0.99);
    expect(low.north).toBeGreaterThan(0.99);
    expect(low.up).toBeGreaterThanOrEqual(0.95);
    expect(low.apart).toBeLessThanOrEqual(1);
    // Too weak rather than too strong: that's why the panel says the strongest part is usually stronger.
    for (const km of [3, 5, 7]) {
      const c = compare(wind, seenOf(), km);
      expect(c.found.w / c.most.w).toBeGreaterThan(0.75);
      expect(c.found.w / c.most.w).toBeLessThan(1);
    }
    // Nothing goes through the ground and the top.
    expect(wind.up.slice(0, ACROSS * ACROSS).every((w) => w === 0)).toBe(true);
    expect(wind.up.slice(-ACROSS * ACROSS).every((w) => w === 0)).toBe(true);
  });

  it("needs every radial's own time", { timeout: 60_000 }, () => {
    const still = { ...frame, motion: { east: 0, north: 0 } };
    const c = compare(solveWind(together(winds(west, still), winds(south, still))), seenOf(still), 3);
    expect(c.up).toBeLessThan(0.8);
  });

  it("gives the same to the last bit with and without WebAssembly", { timeout: 60_000 }, () => {
    // Every tenth measured wind is enough for that.
    const all = together(winds(west), winds(south));
    const few = Object.fromEntries((Object.entries(all) as [string, Float64Array][]).map(([k, v]) => [k, v.filter((_, i) => i % 10 === 0)])) as unknown as typeof all;
    const [a, b] = (["wasm", "js"] as const).map((engine) => {
      run(engine);
      return solveWind(few);
    });
    for (const part of ["east", "north", "up"] as const) same(b![part], a![part], part);
    expect(a!.steps).toBe(b!.steps);
    const flat = solveWind(few, true);
    expect(flat.up.every((w) => w === 0)).toBe(true);
  });

  it("only knows what both radars saw at a good angle", () => {
    const seen = seenOf();
    const level = (k: number) => seen.slice(ACROSS * ACROSS * k, ACROSS * ACROSS * (k + 1)).reduce((a, b) => a + b, 0);
    // The lowest beam is 0.9 km up there, and half a kilometer deep each way.
    expect(level(0)).toBe(0);
    expect(level(4)).toBeGreaterThan(1500);
    // Two radars on one line with the storm: nothing in between them, however much each sees.
    const everything = new Uint8Array(NODES).fill(1);
    const line = seenByBoth({ seen: everything, radar: destination(center, 270, 60) }, { seen: everything, radar: destination(center, 90, 60) }, center);
    expect(line[Math.floor(NODES / 2)]).toBe(0);
    expect(line.reduce((a, b) => a + b, 0)).toBeLessThan(NODES * 0.35);
  });

  it("draws rising, sinking and turning air, and says how strong and from where", { timeout: 60_000 }, () => {
    const volumes = new Map(Object.entries({ wv: west.vel, wr: west.ref, sv: south.vel, sr: south.ref }));
    const request: WindRequest = { frame: { ...frame, groundKm: 0.2 }, coarse: false, radars: [{ ...west.radar, km: 75, vel: "wv", ref: "wr" }, { ...south.radar, km: 75, vel: "sv", ref: "sr" }] };
    const wind = stormWind(request, (k) => volumes.get(k)!)!;
    expect(wind.rising!.ms).toBeGreaterThan(20);
    expect(wind.rising!.ms).toBeLessThan(36);
    expect(wind.rising!.km).toBeGreaterThan(6);
    expect(wind.sinking!.ms).toBeGreaterThan(2);
    expect(wind.fromKm).toBeGreaterThan(0.4);
    expect(wind.fromKm).toBeLessThan(1.5);
    // At the ground in the storm's middle there's nothing: the beams go over it.
    expect(Number.isNaN(wind.east[20 + ACROSS * 20]!)).toBe(true);
    // The middle turns against the clock.
    const turn = rotationOf(wind);
    expect(turn[20 + ACROSS * (20 + ACROSS * 6)]!).toBeGreaterThan(0.005);

    const shells = windShells(wind, 10);
    expect(shells.rising!.indices.length).toBeGreaterThan(300);
    expect(shells.rotation.indices.length).toBeGreaterThan(30);
    for (let i = 0; i < shells.rising!.positions.length; i += 3) expect(Math.abs(shells.rising!.positions[i]!)).toBeLessThanOrEqual(HALF_KM);
    expect(windShells(wind, 60).rising!.indices.length).toBe(0);

    // A radar that's too far: no rising air at all.
    const coarse = stormWind({ ...request, coarse: true }, (k) => volumes.get(k)!)!;
    expect([coarse.up, coarse.rising, coarse.sinking]).toEqual([null, null, null]);
    expect(windShells(coarse, 10).rising).toBeNull();
    expect(windShells(coarse, 10).rotation.indices.length).toBeGreaterThan(0);

    // And without echo, nothing.
    const clear = { ...west.ref[0]!, data: new Uint8Array(west.ref[0]!.data.length) };
    expect(stormWind(request, (k) => (k === "sr" ? south.ref.map((s) => ({ ...clear, ...s, data: new Uint8Array(s.data.length) })) : volumes.get(k)!))).toBeNull();
    expect(LEVELS).toBe(31);
  });
});

describe("a storm's motion from its echo", () => {
  /** A storm of two cells, moved by km to the east and north. */
  const storm = (dx: number, dy: number, time: number) => {
    const s = polarSweep((az, km) => {
      const [x, y] = xyOf(az, km);
      const cell = (cx: number, cy: number, wide: number, dbz: number) => dbz - ((x - cx - dx) ** 2 + (y - cy - dy) ** 2) / wide;
      const dbz = Math.max(cell(40, 30, 2, 60), cell(47, 22, 4, 50));
      return dbz > 5 ? dbz : null;
    }, 0, 75, 0.5, { gates: 400 });
    return { ...s, time };
  };
  const spot = destination({ lat: 35.333, lon: -97.278 }, (Math.atan2(40, 30) * 180) / Math.PI, 50);
  const later = Date.UTC(2026, 4, 1, 22, 10);

  it("follows a storm over ten minutes", () => {
    // 20 m/s to the east and 10 to the north.
    const m = motionFromEcho(storm(0, 0, later), storm(-12, -6, later - 600_000), spot)!;
    expect(m.east).toBeCloseTo(20, 0);
    expect(m.north).toBeCloseTo(10, 0);
  });

  it("says nothing without a storm, or when it was somewhere else altogether", () => {
    expect(motionFromEcho(storm(0, 0, later), storm(-60, -50, later - 600_000), spot)).toBeNull();
    expect(motionFromEcho(storm(80, 80, later), storm(0, 0, later - 600_000), spot)).toBeNull();
    expect(motionFromEcho(storm(0, 0, later), storm(0, 0, later - 60_000), spot)).toBeNull();
  });

  it("only counts when both radars find the same", () => {
    expect(agreed({ east: 20, north: 10 }, { east: 24, north: 8 })).toEqual({ east: 22, north: 9 });
    // Widespread rain on December 23, 2026: one radar's echo fitted in a wrong place.
    expect(agreed({ east: 15.1, north: -8.3 }, { east: 11.9, north: 19.8 })).toBeNull();
    expect(agreed({ east: 20, north: 10 }, null)).toBeNull();
  });
});
