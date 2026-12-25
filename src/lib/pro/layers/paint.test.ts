import { describe, expect, it } from "vitest";
import { nrotField } from "../nexrad/nrot";
import { gateValues, resample } from "../nexrad/polar";
import type { CutParts } from "../nexrad/protocol";
import { azimuthIndex, slantRange, type Sweep } from "../nexrad/sweep";
import { groundRange, levelAt, polarOf } from "../nexrad/sweep-read";
import { gateAt, polarSweep } from "../nexrad/test-sweeps";
import { openLayer } from "./compile";
import { LAYER_COLORS, pictureLevel, type LayerPicture } from "./model";
import { paintLayer, type Around } from "./paint";
import { READY_MADE } from "./ready-made";
import { goodland } from "./testing";

const layer = (code: string, simd = true) => {
  const l = openLayer(code, simd);
  if ("mistakes" in l) throw new Error(l.mistakes.map((m) => `${m.line}: ${m.text} ${m.hint}`).join("\n"));
  return l.ready;
};
const rule = (where: string) => `layer "x"\n  color pink where ${where}\n`;
/** The rule at each gate, "?" where it can't be told, or null. `sure` has whether no rule before it might have been the one. */
const shown = (p: LayerPicture) => Array.from(p.sweep.data, (l) => {
  const x = pictureLevel(l);
  return x === null ? null : x === "no-data" ? "?" : x.rule;
});

const sure = (p: LayerPicture) => Array.from(p.sweep.data, (l) => {
  const x = pictureLevel(l);
  return x === null || (x !== "no-data" && x.sure);
});

const DANGER = `layer "Danger spots"
  color pink "Rotation inside the storm"
    where rotation > 0.4 and rain > 30 dBZ
  color orange "Very heavy core, hail possible"
    where rain > 55 dBZ
  color gray "Other rain"
    where rain > 15 dBZ
`;

describe("the approved example", () => {
  const { ref, vel } = goodland();
  const cut: CutParts = { REF: ref, VEL: vel, ROT: nrotField(vel) };
  // As the approved picture was made (plain JavaScript).
  const rain = gateValues(ref);
  const turning = resample(cut.ROT!, vel, ref);
  const picked = Array.from(rain, (d, i) => (turning[i]! > 0.4 && d > 30 ? 0 : d > 55 ? 1 : d > 15 ? 2 : null));

  it.each([true, false])("paints exactly its gates (several at once: %s)", (simd) => {
    const p = paintLayer(layer(DANGER, simd), cut);
    expect(p.gates).toEqual([44, 343, 8745]);
    const got = shown(p);
    expect(got).toEqual(picked);
    // Where the echo is strong enough for the first rule but the wind is missing, there may be rotation: the color has stripes.
    const unsure = Array.from(rain, (d, i) => d > 30 && Number.isNaN(turning[i]));
    expect(sure(p)).toEqual(unsure.map((x) => !x));
    expect(p.untold).toBe(unsure.filter((x) => x).length);
    expect(p.untold).toBeGreaterThan(0);
    expect(p.notes).toEqual([]);
  });

  it("shows its rotation in the ready-made rotation layer too", () => {
    // The storm had a tornado warning, and its rotation stays under 1 in this scan.
    const { code } = READY_MADE.find((l) => l.id === "rotation")!;
    const [extreme, strong, some] = paintLayer(layer(code), cut).gates;
    expect([extreme, strong]).toEqual([0, 0]);
    expect(some).toBe(44);
  });

  it("paints the approved picture", () => {
    // The picture's 900 × 900 points, 76 km across, over the storm.
    const p = paintLayer(layer(DANGER), cut).sweep;
    const [N, half, lat0, lon0] = [900, 38, 40.08, -100.92];
    const n = [0, 0, 0];
    const lut = azimuthIndex(p);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const lat = lat0 + (((N / 2 - y) / N) * 2 * half) / 111.2;
        const lon = lon0 + (((x - N / 2) / N) * 2 * half) / (111.2 * Math.cos((lat0 * Math.PI) / 180));
        const { km, az } = polarOf(p, lat, lon);
        // The picture took the distance along the ground for that along the beam; the map doesn't.
        const g = Math.round((km - p.firstGateKm) / p.gateKm);
        const r = lut[Math.floor(az * 10) % 3600]!;
        const level = r < 0 || g < 0 || g >= p.nGates ? 0 : p.data[r * p.nGates + g]!;
        const s = pictureLevel(level);
        if (s && s !== "no-data") n[s.rule]!++;
      }
    // Counted from the approved picture.
    expect(n).toEqual([1286, 10271, 243716]);
  });
});

/** A made-up scan: `f` gives a reading at an azimuth and a distance (km), null where there's nothing. */
type F = (az: number, km: number) => number | null;
const SMALL = { radials: 360, gates: 400, gateKm: 0.5 };
const rainOf = (f: F, time = 0): Sweep => ({ ...polarSweep(f, -32, 80, 0.5, SMALL), time });
const all = (p: LayerPicture) => new Set(shown(p));

describe("what a layer reads", () => {
  const ref = rainOf(() => 40);
  const vel = polarSweep((az) => (az < 180 ? 60 : -60), -100, 100, 0.5, SMALL);
  const at = (p: LayerPicture, az: number, km: number) => shown(p)[gateAt(p.sweep, az, km)];

  it("rain, wind, correlation and differential reflectivity", () => {
    const cut: CutParts = { REF: ref, VEL: vel, RHO: polarSweep(() => 0.8, 0.2, 1.05, 0.0034, SMALL), ZDR: polarSweep(() => 2, -8, 8, 0.0625, SMALL) };
    expect(all(paintLayer(layer(rule("rain == 40 dBZ")), cut))).toEqual(new Set([0]));
    const wind = paintLayer(layer(rule("wind > 50 kt")), cut);
    expect([at(wind, 90, 50), at(wind, 270, 50)]).toEqual([0, null]);
    expect(all(paintLayer(layer(rule("abs(wind) to mph > 69 mph")), cut))).toEqual(new Set([0]));
    expect(all(paintLayer(layer(rule("correlation > 0.79 and correlation < 0.81 and zdr >= 2 dB")), cut))).toEqual(new Set([0]));
  });
  it("wind with the storm's motion taken out", () => {
    // 40 kt toward the east: all of it is along the beam to the east, none to the north.
    const p = paintLayer(layer(rule("storm_wind > 19.5 kt and storm_wind < 20.5 kt")), { REF: ref, VEL: vel }, { motion: { towardDeg: 90, speedKt: 40 } });
    expect([at(p, 90, 50), at(p, 1, 50), at(p, 270, 50)]).toEqual([0, null, null]);
    expect(p.notes).toEqual([]);
    const none = paintLayer(layer(rule("storm_wind > 10 kt")), { REF: ref, VEL: vel });
    expect([all(none), none.notes]).toEqual([new Set(["?"]), ["no-motion"]]);
  });
  it("the distance from the radar and from a place, along the ground", () => {
    const p = paintLayer(layer(rule("from_radar < 50 km")), { REF: ref });
    expect([at(p, 10, 49), at(p, 10, 51), at(p, 200, 49)]).toEqual([0, null, 0]);
    const place = { lat: ref.lat + 0.9, lon: ref.lon + 0.4 };
    const near = paintLayer(layer(rule("from_place to mi < 10 mi")), { REF: ref }, { place }).sweep;
    for (const [north, east] of [[0, 0], [0.13, 0], [0.16, 0], [0, 0.16], [0, 0.19], [-0.1, -0.1], [-0.12, -0.12]] as const) {
      const [lat, lon] = [place.lat + north, place.lon + east];
      const far = polarOf(place, lat, lon).km / 1.609344;
      expect([north, east, pictureLevel(levelAt(near, lat, lon)) !== null]).toEqual([north, east, far < 10]);
    }
    const nowhere = paintLayer(layer(rule("from_place < 10 km")), { REF: ref });
    expect([all(nowhere), nowhere.notes]).toEqual([new Set(["?"]), ["no-place"]]);
  });
  it("turns distance along the beam into distance along the ground", () => {
    for (const e of [0.5, 3, 19.5]) for (const km of [1, 60, 300]) expect(slantRange(groundRange(km, e), e)).toBeCloseTo(km, 6);
  });
});

describe("the scan before", () => {
  const MIN = 60_000;
  const spot = (az0: number, km0: number, dbz: number): F => {
    const [cx, cy] = [km0 * Math.sin((az0 * Math.PI) / 180), km0 * Math.cos((az0 * Math.PI) / 180)];
    return (az, km) => (Math.hypot(km * Math.sin((az * Math.PI) / 180) - cx, km * Math.cos((az * Math.PI) / 180) - cy) < 8 ? dbz : null);
  };
  const grew = layer(rule("rain - rain_before > 10 dBZ"));
  const run = (now: Sweep, before: Sweep | null, around: Around = {}) => paintLayer(grew, { REF: now }, { before: before && { REF: before }, ...around });

  it("is compared where the storm was then", () => {
    // 60 km east of the radar, 30 kt toward the north for six minutes: 5.6 km.
    const now = rainOf(spot(90, 60, 50), 6 * MIN);
    const then = rainOf((az, km) => spot(90 + (Math.atan2(5.556, 60) * 180) / Math.PI, Math.hypot(60, 5.556), 45)(az, km), 0);
    const moved = run(now, then, { motion: { towardDeg: 0, speedKt: 30 } });
    const still = run(now, then);
    expect(still.notes).toEqual(["same-spot"]);
    expect(moved.notes).toEqual([]);
    // 45 to 50 isn't more than 10, except along the edge, where a gate can fall just outside.
    expect(moved.gates[0]!).toBeLessThan(still.gates[0]! / 5);
  });
  it("counts echo that's new as grown from nothing", () => {
    const p = run(rainOf(spot(45, 80, 30), 5 * MIN), rainOf(() => null, 0));
    expect(p.gates[0]).toBeGreaterThan(100);
    expect(p.untold).toBe(0);
  });
  it("can't be told without one, or with one from long ago", () => {
    const now = rainOf(spot(45, 80, 30), 60 * MIN);
    for (const [before, note] of [[null, "no-before"], [rainOf(() => 5, 25 * MIN), "old-before"], [rainOf(() => 5, 61 * MIN), "no-before"]] as const) {
      const p = run(now, before);
      expect([p.gates[0], p.notes]).toEqual([0, [note]]);
      expect(p.untold).toBeGreaterThan(100);
    }
  });
  it("needn't have the same gates", () => {
    const coarse = { ...polarSweep(() => 20, -32, 80, 0.5, { radials: 360, gates: 200, gateKm: 1, start: 0.5 }), time: 0 };
    const now = rainOf(() => 40, 5 * MIN);
    for (const motion of [null, { towardDeg: 200, speedKt: 25 }]) {
      const p = run(now, coarse, { motion });
      expect(p.gates[0]!).toBeGreaterThan(now.data.length * 0.95);
    }
  });
});

describe("places without data", () => {
  it("look different from places where nothing is", () => {
    // Echo from 20 to 60 km, wind only up to 40 km.
    const ref = rainOf((_, km) => (km > 20 && km < 60 ? 45 : null));
    const vel = polarSweep((_, km) => (km < 40 ? 10 : null), -100, 100, 0.5, SMALL);
    const p = paintLayer(layer(rule("wind > 50 kt")), { REF: ref, VEL: vel });
    const at = (km: number) => shown(p)[gateAt(p.sweep, 100, km)];
    // No echo: nothing there. Echo and wind: known, and it isn't strong. Echo without wind: nobody knows.
    expect([at(10), at(30), at(50), at(80)]).toEqual([null, null, "?", null]);
    const levels = new Set(p.sweep.data);
    expect(levels).toEqual(new Set([0, 1, 2]));
    // Every other stripe is gray, the ones between are clear.
    expect([p.colors[4 * 1 + 3], p.colors[4 * 2 + 3], p.colors[3]]).toEqual([105, 0, 0]);
    // The rain alone settles it.
    expect(paintLayer(layer(rule("wind > 50 kt and rain > 50 dBZ")), { REF: ref, VEL: vel }).untold).toBe(0);
  });
  it("have stripes over the color of a later rule", () => {
    // Rain all over, wind only up to 40 km: past that the first rule might have been the one.
    const cut = { REF: rainOf(() => 45), VEL: polarSweep((_, km) => (km < 40 ? 10 : null), -100, 100, 0.5, SMALL) };
    const p = paintLayer(layer(`layer "x"\n  color pink where wind > 50 kt\n  color teal where rain > 20 dBZ\n  color gray where rain > 50 dBZ\n`), cut);
    const levels = (km: number) => [...new Set(Array.from({ length: 12 }, (_, i) => p.sweep.data[gateAt(p.sweep, 100, km + i * SMALL.gateKm)]!))].sort((a, b) => a - b);
    const color = (level: number) => [...p.colors.subarray(level * 4, level * 4 + 4)];
    const TEAL = [0x2f, 0xd6, 0xa3, 255];
    expect(levels(20).map((l) => [pictureLevel(l), color(l)])).toEqual([[{ rule: 1, sure: true }, TEAL]]);
    const [stripe, between] = levels(60);
    expect(levels(60).map(pictureLevel)).toEqual([{ rule: 1, sure: false }, { rule: 1, sure: false }]);
    expect(color(between!)).toEqual(TEAL);
    expect(color(stripe!)).not.toEqual(TEAL);
    expect(color(stripe!)[3]).toBe(255);
    // Each gate counts for its color, and for what isn't known.
    expect(p.gates[1]).toBeGreaterThan(p.sweep.data.length * 0.95);
    expect(p.untold).toBeGreaterThan(p.sweep.data.length * 0.7);
    expect(p.sweep.table[stripe!]).toBe(1);
  });
  it("say when a whole part of the scan is missing", () => {
    const REF = rainOf(() => 40);
    expect(paintLayer(layer(rule("rotation > 1 and wind > 5 kt")), { REF }).notes).toEqual(["no-wind"]);
    expect(paintLayer(layer(rule("correlation < 0.8 and zdr < 1 dB")), { REF }).notes).toEqual(["no-dual-pol"]);
    expect(paintLayer(layer(rule("rain > 1 dBZ")), { REF }).notes).toEqual([]);
  });
});

describe("a picture", () => {
  it("has each rule's color, and none for what's hidden", () => {
    const code = `layer "x"\n  color none where from_radar < 30 km\n  color teal where rain > 50 dBZ\n  color gray where rain > 0 dBZ\n`;
    const p = paintLayer(layer(code), { REF: rainOf((az) => (az < 90 ? 60 : 20)) });
    const at = (az: number, km: number) => p.sweep.data[gateAt(p.sweep, az, km)]!;
    const color = (level: number) => `#${[0, 1, 2].map((i) => p.colors[level * 4 + i]!.toString(16).padStart(2, "0")).join("")}`;
    expect(at(10, 20)).toBe(0);
    expect(color(at(10, 60))).toBe(LAYER_COLORS.teal);
    expect(color(at(200, 60))).toBe(LAYER_COLORS.gray);
    expect(p.gates[0]).toBe(0);
    expect(p.gates[1]! + p.gates[2]!).toBeGreaterThan(p.sweep.data.length * 0.8);
  });
  it("stops a layer that takes too long, and the next one runs", () => {
    const REF = rainOf(() => 40);
    const endless = `${rule("f(rain) > 1 dBZ")}\nfn f(x: dBZ) -> dBZ {\n  var n = x\n  while n > 0 dBZ { n += 1 dBZ }\n  return n\n}`;
    expect(() => paintLayer(layer(endless), { REF })).toThrow("This layer takes too long.");
    expect(all(paintLayer(layer(rule("rain > 1 dBZ")), { REF }))).toEqual(new Set([0]));
  });
});
