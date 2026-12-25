import { describe, expect, it } from "vitest";
import type { Sweep } from "../nexrad/sweep";
import settings from "../../../../trial-3d/rotation/settings.json";
import { DEBRIS, DEBRIS_HOLDS, debrisArea, hasDebris } from "./debris";
import { findRotations } from "./find";
import { columnOf, motionAhead, ownMotion, placeAt, Tracker, type Look, type Settings } from "./track";

const DEG = Math.PI / 180;
/** A made tilt: `value` at km east and north of the radar, on half-degree rays and 250 m gates. */
function made(value: (x: number, y: number, az: number) => number, lo: number, step: number, elevation = 0.5): Sweep {
  const R = 720, G = 480, data = new Uint16Array(R * G), table = Float32Array.from({ length: 4000 }, (_, i) => (i < 2 ? NaN : lo + (i - 2) * step));
  for (let r = 0; r < R; r++) for (let g = 0; g < G; g++) {
    const az = (r + 0.5) * 0.5 * DEG, km = 2 + g * 0.25, v = value(km * Math.sin(az), km * Math.cos(az), az);
    data[r * G + g] = v === v ? Math.round((v - lo) / step) + 2 : 0;
  }
  return { lat: 35, lon: -97, heightM: 370, time: 1_600_000_000_000, elevation, nRadials: R, nGates: G, firstGateKm: 2, gateKm: 0.25, azStart: Float32Array.from({ length: R }, (_, r) => r * 0.5), azWidth: new Float32Array(R).fill(0.5), seconds: Float32Array.from({ length: R }, (_, r) => r / 40), data, table, special: [] };
}
/** The wind along the beam (knots) in a turning column of so many m/s at `core` km. Way 1: counterclockwise. */
const vortex = (cx: number, cy: number, speed: number, core = 1.5, way = 1) => made((x, y, az) => {
  const dx = x - cx, dy = y - cy, d = Math.max(1e-6, Math.hypot(dx, dy)), w = speed * (d < core ? d / core : core / d) * way;
  return ((-dy / d) * w * Math.sin(az) + (dx / d) * w * Math.cos(az)) * 1.943844;
}, -150, 0.1);
const rain = made(() => 45, -30, 0.1);

describe("rotation in a tilt", () => {
  for (const [x, y] of [[20, 25], [-40, 30], [0.5, 60], [50, -70]] as const)
    it(`is found where it is, ${Math.round(Math.hypot(x, y))} km away, also across north`, () => {
      const [r] = findRotations(vortex(x, y, 30), rain, 10);
      expect(Math.hypot(r!.x - x, r!.y - y)).toBeLessThan(0.4);
      expect(r!.speed).toBeGreaterThan(22);
      expect(r!.speed).toBeLessThan(31);
    });
  it("isn't the other way round, weak, or without echo", () => {
    expect(findRotations(vortex(20, 25, 30, 1.5, -1), rain, 10).filter((r) => Math.hypot(r.x - 20, r.y - 25) < 1.5)).toEqual([]);
    expect(findRotations(vortex(20, 25, 6), rain, 10)).toEqual([]);
    expect(findRotations(vortex(20, 25, 30), made(() => 5, -30, 0.1), 10)).toEqual([]);
  });
  it("isn't made from an even wind", () => {
    expect(findRotations(made((_x, _y, az) => 60 * Math.cos(az - 1), -150, 0.1), rain, 10)).toEqual([]);
  });
});

describe("the debris sign's area", () => {
  const at = { x: 20, y: 25 }, spot = (km: number, inside: number, outside: number, lo: number, step: number) => made((x, y) => (Math.hypot(x - at.x, y - at.y) < km ? inside : outside), lo, step);
  it("is about the area of low correlation in strong echo", () => {
    const a = debrisArea(spot(1, 0.6, 0.98, 0, 0.001), rain, at, { correlation: 0.8, echo: 35 });
    expect(a).toBeGreaterThan(2.7);
    expect(a).toBeLessThan(3.6);
  });
  it("is nothing in weak echo, in rain, or away from the rotation", () => {
    expect(debrisArea(spot(1, 0.6, 0.98, 0, 0.001), made(() => 20, -30, 0.1), at, { correlation: 0.8, echo: 35 })).toBe(0);
    expect(debrisArea(spot(1, 0.98, 0.98, 0, 0.001), rain, at, { correlation: 0.8, echo: 35 })).toBe(0);
    expect(debrisArea(spot(1, 0.6, 0.98, 0, 0.001), rain, { x: 30, y: 25 }, { correlation: 0.8, echo: 35 })).toBe(0);
  });
});

describe("the debris sign's rule", () => {
  it("is the one that was picked and counted", () => expect(DEBRIS).toEqual(settings.debris));
  it("isn't shown, because it failed its count", () => expect(DEBRIS_HOLDS).toBe(false));
  it("needs strong rotation, enough area and a near radar, all three", () => {
    expect(hasDebris(20, 60, 2)).toBe(true);
    expect(hasDebris(19.9, 60, 2)).toBe(false);
    expect(hasDebris(20, 60, 1.9)).toBe(false);
    expect(hasDebris(40, 65, 10)).toBe(false);
  });
});

const T0 = 1_600_000_000_000, S: Settings = { least: 15, reach: 5, misses: 2, share: 0.5, over: 15 };
const rot = (x: number, y: number, min: number, speed = 20, z = 1, motion = { east: 1, north: 0 }) => ({ x, y, z, time: T0 + min * 60_000, speed, across: 2, shear: 0.01, motion });
const look = (min: number, low: ReturnType<typeof rot>[], lift = true): Look => ({ time: T0 + min * 60_000 + 10_000, low, above: lift ? [{ elevation: 0.9, rotations: low.map((r) => ({ ...r, z: r.z + 1 })) }] : [] });

describe("following", () => {
  it("keeps one storm's rotation apart from its neighbor's", () => {
    const t = new Tracker(S);
    for (let k = 0; k < 6; k++) t.look(look(5 * k, [rot(5 * k, 30, 5 * k), rot(5 * k + 9, 30, 5 * k, 30)]));
    expect(t.tracks).toHaveLength(2);
    expect(t.tracks[0]!.columns.map((c) => c.x)).toEqual([0, 5, 10, 15, 20, 25]);
  });
  it("starts only with a second tilt and enough strength, but goes on with less", () => {
    const t = new Tracker(S);
    expect(t.look(look(0, [rot(0, 30, 0)], false))).toEqual([]);
    expect(t.look(look(5, [rot(5, 30, 5, 14)]))).toEqual([]);
    expect(t.look(look(10, [rot(10, 30, 10)]))).toHaveLength(1);
    expect(t.look(look(15, [rot(15, 30, 15, 13)], false))).toHaveLength(1);
  });
  it("ends after so many scans without it, and doesn't take one far away", () => {
    const t = new Tracker(S);
    t.look(look(0, [rot(0, 30, 0)]));
    expect(t.look(look(5, [rot(25, 30, 5)]))).toHaveLength(1);
    expect(t.tracks[0]!.over).toBe(false);
    t.look(look(10, []));
    expect(t.tracks[0]!.over).toBe(true);
    expect(t.tracks[0]!.columns).toHaveLength(1);
  });
  it("moves on with a share of its own motion and the storm's", () => {
    const track = { columns: [0, 5, 10].map((m) => columnOf(rot(0, 30 + m, m), [])) };
    expect(ownMotion(track, 15)).toEqual({ east: 0, north: 1 });
    expect(motionAhead(track, S)).toEqual({ east: 0.5, north: 0.5 });
    expect(placeAt(track, T0 + 20 * 60_000, S)).toEqual({ x: 5, y: 45 });
    expect(ownMotion({ columns: track.columns.slice(0, 2) }, 15)).toBeNull();
  });
  it("takes tilts to the same minute before it stacks them", () => {
    const c = columnOf(rot(10, 30, 4), [{ elevation: 0.9, rotations: [rot(6, 30, 0, 20, 2)] }, { elevation: 1.3, rotations: [rot(6, 30, 0, 20, 3)] }]);
    expect(c.levels.map((l) => l.x)).toEqual([10, 10, 10]);
  });
});
