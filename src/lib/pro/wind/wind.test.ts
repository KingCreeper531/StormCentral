import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { destination } from "@/lib/geo";
import { same } from "@/lib/stormy/kernels/reference/sweeps";
import { useEngine as run } from "@/lib/stormy/runtime";
import type { Sweep } from "../nexrad/sweep";
import { polarSweep, xyOf } from "../nexrad/test-sweeps";
import { readVolume } from "../nexrad/test-volumes";
import { stormMotion } from "../storm-tools";
import { scanStorm, windAt, type Scan } from "./made-storm";
import { agreed, drawnFor, followed, isClear, motionFromEcho, type Found } from "./motion";
import { ACROSS, echoAbove, HALF_KM, LEVELS, measuredWinds, type Measured, NODES, RISE_KM, seenBy, seenByBoth, solveWind, STEP_KM, together, type Wind, type WindFrame } from "./solve";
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
    // Too weak: that's why the panel says that in a steady storm the real peak is usually stronger.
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

  it("gives no rising or sinking air in snow, where the fit makes up a lot", { timeout: 60_000 }, () => {
    // December 17, 2020, 02:58 UTC, New York: KOKX and KDIX, 100 km away each.
    const spot = { lat: 40.81, lon: -74.05 };
    const tilts = readVolume("snow");
    const volumes = new Map<string, Sweep[]>();
    const radars = [...new Set(tilts.map((s) => s.lat))].map((lat, i) => {
      const own = tilts.filter((s) => s.lat === lat);
      volumes.set(`vel${i}`, own.filter((s) => s.nyquist)).set(`ref${i}`, own.filter((s) => !s.nyquist));
      return { lat, lon: own[0]!.lon, km: 100, vel: `vel${i}`, ref: `ref${i}` };
    }) as unknown as WindRequest["radars"];
    const snow: WindFrame = { center: spot, groundKm: 0, at: 1608173913562, motion: { east: 16.8, north: 22.2 } };
    const measured = radars.map((r) => measuredWinds(volumes.get(r.vel)!, volumes.get(r.ref)!, snow)) as [Measured, Measured];
    expect(Math.min(...solveWind(together(...measured)).up)).toBeLessThan(-15);

    const found = stormWind({ frame: snow, coarse: false, radars }, (k) => volumes.get(k)!)!;
    expect([found.strong, found.up, found.rising, found.sinking]).toEqual([false, null, null, null]);
    expect([windShells(found, 5).rising, windShells(found, 5).sinking]).toEqual([null, null]);
    // The wind across stays, and how fast it changes with height: from the east with 28 m/s 1.5 km up, and 16 at 2.5.
    const east = (level: number) => found.east[20 + ACROSS * (20 + ACROSS * level)]!;
    expect(east(3)).toBeCloseTo(-28, 0);
    expect(east(5)).toBeCloseTo(-16, 0);
  });

  it("only takes strong echo high above the ground and near the spot for a storm", () => {
    // One tilt at 4 degrees, 60 km from the radar: 4.4 km up there. 45 dBZ in a square of 4 km, `x` km east of the spot.
    const radar = { lat: 35.333, lon: -97.278 };
    const spot = destination(radar, 90, 60);
    const area = (x: number, dbz = 40, up = 4, seconds = 0) => {
      const tilt = polarSweep((az, km) => (([e, n]) => (Math.abs(e - 60 - x) <= 2 && Math.abs(n) <= 2 ? 45 : 20))(xyOf(az, km)), 0, 75, 0.5, { gates: 400, elevation: 4 });
      return echoAbove([tilt], { center: spot, groundKm: 0.4, at: seconds * 1000, motion }, dbz, up, 10);
    };
    expect(area(0)).toBeGreaterThan(13);
    expect(area(0)).toBeLessThan(19);
    expect([area(0, 50), area(0, 40, 6), area(20)]).toEqual([0, 0, 0]);
    // Scanned before the grid's time, it has moved on until then: 20 m/s to the east for 1000 seconds.
    expect([area(0, 40, 2, 1000), area(-20, 40, 2, 1000) > 13]).toEqual([0, true]);
  });

  it("leaves out tilts whose winds couldn't be unfolded", () => {
    const bare = { ...west, vel: west.vel.map((s, i) => (i === 3 ? { ...s, nyquist: undefined } : s)) };
    const [all, fewer] = [winds(west), winds(bare)];
    expect(fewer.along.length).toBeGreaterThan(0);
    expect(fewer.along.length).toBeLessThan(all.along.length);
    expect(winds({ ...west, vel: west.vel.filter((_, i) => i !== 3) }).along).toEqual(fewer.along);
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

  it("counts both radars together only when they find the same", () => {
    expect(agreed({ east: 20, north: 10 }, { east: 24, north: 8 })).toEqual({ east: 22, north: 9 });
    // Widespread rain on December 23, 2026: one radar's echo fitted in a wrong place.
    expect(agreed({ east: 15.1, north: -8.3 }, { east: 11.9, north: 19.8 })).toBeNull();
    expect(agreed({ east: 20, north: 10 }, null)).toBeNull();
  });

  it("takes one radar's motion before the cells' mean, which decides when the radars contradict each other", () => {
    const [a, b, cells] = [{ east: 20, north: 10 }, { east: 24, north: 8 }, { east: 5, north: 25 }];
    expect(followed(a, b, cells)).toEqual({ east: 22, north: 9 });
    expect([followed(a, null, cells), followed(null, b, cells), followed(null, null, cells), followed(null, null, null)]).toEqual([a, b, cells, null]);
    // Contradicting: the one that the cells back, else the cells, else nothing.
    const wrong = { east: -20, north: -15 };
    expect([followed(a, wrong, { east: 15, north: 14 }), followed(wrong, a, { east: 15, north: 14 }), followed(a, wrong, cells), followed(a, wrong, null)]).toEqual([a, a, cells, null]);
  });

  it("is clear when both radars find the same, twice in a row", () => {
    const now: Found = [{ east: 24, north: 7 }, { east: 22, north: 6 }];
    expect(isClear(now, [{ east: 26, north: 10 }, { east: 25, north: 7 }])).toBe(true);
    // Moved along itself, a line of rain fits too: 6 minutes before it was another way.
    expect(isClear(now, [{ east: 30, north: -8 }, { east: 31, north: -6 }])).toBe(false);
    expect(isClear(now, [{ east: 26, north: 10 }, null])).toBe(false);
    expect(isClear([now[0], null], now)).toBe(false);
    expect(isClear([now[0], { east: 5, north: 30 }], now)).toBe(false);
  });

  it("only takes a motion that was drawn for this storm", () => {
    // 20 m/s to the east, drawn at `later`.
    const place = { lat: 35, lon: -97 };
    const drawn = stormMotion({ ...place, t: later - 900_000 }, { ...destination(place, 90, 18), t: later })!;
    const there = destination(place, 90, 18);
    const m = drawnFor(drawn, there, later)!;
    expect(m.east).toBeCloseTo(20, 0);
    expect(Math.abs(m.north)).toBeLessThan(0.5);
    // Half an hour on, the storm has gone 36 km; the same place then, or another storm 60 km away, isn't it.
    expect(drawnFor(drawn, destination(there, 90, 36), later + 1_800_000)).not.toBeNull();
    expect([drawnFor(drawn, there, later + 1_800_000), drawnFor(drawn, destination(there, 0, 60), later)]).toEqual([null, null]);
    // Another day, and a slip of the hand: 100 m/s.
    expect(drawnFor(drawn, there, later - 7 * 365 * 86_400_000)).toBeNull();
    const slip = stormMotion({ ...place, t: later - 180_000 }, { ...there, t: later })!;
    expect([slip.speedKt > 180, drawnFor(slip, there, later), drawnFor(null, there, later)]).toEqual([true, null, null]);
  });
});
