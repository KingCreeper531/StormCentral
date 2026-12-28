import { describe, expect, it } from "vitest";
import { MercatorCoordinate } from "maplibre-gl";
import { bearingDeg, destination, haversineKm } from "../geo";
import type { Sweep } from "./nexrad/sweep";
import { DECODED_SCALES } from "./scales";
import { atHeight, BEAM_RAD, COARSE, coarseSize, placeOn, mercator, stormScan, TOP_DBZ, type StormScan } from "./volume-over-map";

const RADAR = { lat: 35.3331, lon: -97.2775 };
/** Half-degree radials and gates of 250 m; `echo` says what a gate shows, dBZ. */
function sweep(elevation: number, echo: (az: number, km: number) => number | null): Sweep {
  const [nRadials, nGates] = [720, 600];
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < nGates; g++) data[r * nGates + g] = ((v) => (v == null ? 0 : v * 2 + 66))(echo(r / 2 + 0.25, 0.125 + g / 4));
  const table = Float32Array.from({ length: 256 }, (_, i) => (i < 2 ? NaN : (i - 66) / 2));
  return { ...RADAR, heightM: 388, time: 0, elevation, nRadials, nGates, firstGateKm: 0.125, gateKm: 0.25, azStart: Float32Array.from({ length: nRadials }, (_, i) => i / 2), azWidth: new Float32Array(nRadials).fill(0.5), data, table, special: [] };
}
/** The cells with echo, and where the map itself (MapLibre) says each of them is. */
function onMap(s: StormScan) {
  const o = MercatorCoordinate.fromLngLat([s.origin.lon, s.origin.lat]);
  const m = o.meterInMercatorCoordinateUnits();
  const [nx, ny, nz] = s.size;
  const out: { lat: number; lon: number; km: number; dbz: number; part: number; measured: number; light: number; i: number; j: number; k: number }[] = [];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const [r, g, b, a] = s.cells.subarray(4 * ((k * ny + j) * nx + i));
        if (g! < 128) continue;
        const c = new MercatorCoordinate(o.x + (i + 0.5 - nx / 2) * s.stepM * m, o.y + (j + 0.5 - ny / 2) * s.stepM * m, (s.bottomM + k * s.upM) * m);
        const { lng, lat } = c.toLngLat();
        out.push({ lat, lon: lng, km: s.bottomM / 1000 + (k * s.upM) / 1000, dbz: (r! / g!) * TOP_DBZ, part: g! / 255, measured: a! / 255, light: b! / 255, i, j, k });
      }
  return out;
}
const FOCUS = destination(RADAR, 272, 40);
const options = { focus: FOCUS, radiusKm: 30, threshold: 20, scale: DECODED_SCALES.ref, across: 192 };
/** A tower 4 km deep and 10 degrees wide around 40 km west, on these beams. */
const tower = (elevations: number[], dbz = 50) => elevations.map((e) => sweep(e, (az, km) => (Math.abs(az - 272) < 5 && Math.abs(km - 40) < 2 ? dbz : null)));

/** How high a beam's middle is, km over the sea, straight from the 4/3 earth's own sum: the slant way out, squared over its width, and the beam's rise. */
function beamAt(away: number, elevation: number): number {
  const [a, e] = [(4 / 3) * 6371.0088, (elevation * Math.PI) / 180];
  const slant = (a * Math.sin(away / a)) / Math.cos(e + away / a);
  return 0.388 + Math.sqrt(slant ** 2 + a ** 2 + 2 * slant * a * Math.sin(e)) - a;
}

describe("a storm over the map", () => {
  it("stands where the radar saw it, as high as the beam was", () => {
    const s = stormScan(tower([10]), options)!;
    const all = onMap(s);
    expect(all.length).toBeGreaterThan(100);
    const cell = s.stepM / 1000;
    const heights = new Map<string, number[]>();
    for (const p of all) {
      const away = haversineKm(RADAR, p);
      expect(Math.abs(bearingDeg(RADAR, p) - 272)).toBeLessThan(5.3);
      expect(away).toBeGreaterThan(37.2 - cell);
      expect(away).toBeLessThan(41.5 + cell);
      const at = `${p.i} ${p.j}`;
      heights.set(at, [...(heights.get(at) ?? []), p.km - beamAt(away, 10)]);
      expect(p.dbz).toBeCloseTo(50, 0);
      expect(p.measured).toBe(1);
    }
    // Over each spot the middle of what's drawn is the middle of the beam, and it's as tall as the beam is wide: half a cell more or less.
    for (const off of heights.values()) {
      expect(Math.abs((off[0]! + off.at(-1)!) / 2)).toBeLessThan(cell * 0.6);
      expect(Math.abs(off.length * cell - 40.6 * BEAM_RAD)).toBeLessThan(cell * 1.2);
    }
  });
  it("is as tall on the map as it's wide: one scale up and along the ground", () => {
    const s = stormScan(tower([0.5, 10]), options)!;
    expect(s.upM).toBe(s.stepM);
    expect(s.stepM).toBe(60_000 / 192);
    const highest = Math.max(...onMap(s).map((p) => p.km));
    expect(Math.abs(highest - s.top.km)).toBeLessThan(40 * BEAM_RAD);
  });
  it("leaves open what no beam saw, and says nothing under the lowest", () => {
    const heights = onMap(stormScan(tower([2, 8]), options)!).map((p) => p.km - beamAt(haversineKm(RADAR, p), 2));
    // Between 2 and 8 degrees, 40 km out, are over 3 km that nobody looked at.
    expect(heights.some((h) => h > 0.8 && h < 3.2)).toBe(false);
    expect(heights.some((h) => h > 3.6)).toBe(true);
    expect(Math.min(...heights)).toBeGreaterThan(-0.6);
  });
  it("works out what's between two beams close to each other, marks it, and stays between them", () => {
    const made = onMap(stormScan([tower([2], 40)[0]!, tower([4], 60)[0]!], options)!).filter((p) => p.measured < 0.35);
    expect(made.length).toBeGreaterThan(0);
    for (const p of made) {
      const away = haversineKm(RADAR, p);
      expect(p.km).toBeGreaterThan(beamAt(away, 2));
      expect(p.km).toBeLessThan(beamAt(away, 4));
      expect(p.dbz).toBeGreaterThan(40);
      expect(p.dbz).toBeLessThan(60);
      expect(p.part).toBeLessThan(0.85);
    }
  });
  it("doesn't go on over a beam into one that saw nothing there", () => {
    const beam = (z: number, part: number) => ({ z, half: 0.3, dbz: part ? 50 : 0, part });
    expect(atHeight([beam(2, 1), beam(3, 0)], 2.5, 0.3)).toMatchObject({ part: 0, measured: 0 });
    expect(atHeight([beam(2, 1), beam(3, 1)], 2.5, 0.2)).toMatchObject({ dbz: 50, part: 0.8, measured: 0 });
    // With less room between them than two cells it's hardly thinner.
    expect(atHeight([beam(2, 1), beam(2.7, 1)], 2.35, 0.3).part).toBeGreaterThan(0.95);
    // Past two beams' room it's open.
    expect(atHeight([beam(2, 1), beam(4, 1)], 3, 0.3)).toMatchObject({ part: 0 });
    // Within the beam an echo is itself, over its middle and under it.
    for (const z of [1.9, 2, 2.1]) expect(atHeight([beam(2, 1), beam(3, 0)], z, 0.3)).toEqual({ dbz: 50, part: 1, measured: 1 });
  });
  it("keeps an edge in its own color, and only gets darker below", () => {
    const s = stormScan(tower([0.5, 1.5, 2.5, 3.5], 60), options)!;
    const all = onMap(s);
    // No greener rim around the red that no radar saw.
    expect(Math.min(...all.map((p) => p.dbz))).toBeGreaterThan(58);
    const column = all.filter((p) => p.i === 96 && p.j === 96).sort((a, b) => a.k - b.k);
    expect(column.length).toBeGreaterThan(4);
    expect(column[0]!.light).toBeLessThan(column.at(-1)!.light - 0.2);
  });
  it("is brighter on the side the light comes from, and throws its shadow to the other", () => {
    const [east, west] = [stormScan(tower([0.5, 1.5, 2.5, 3.5], 60), { ...options, light: [0.8, 0, 0.6] })!, stormScan(tower([0.5, 1.5, 2.5, 3.5], 60), { ...options, light: [-0.8, 0, 0.6] })!];
    // The tower's own east and west walls, half way up.
    const walls = (s: StormScan) => {
      const row = onMap(s).filter((p) => p.j === 96 && Math.abs(p.km - 2) < 0.2).sort((a, b) => a.i - b.i);
      return { west: row[0]!.light, east: row.at(-1)!.light };
    };
    expect(walls(east).east).toBeGreaterThan(walls(east).west + 0.1);
    expect(walls(west).west).toBeGreaterThan(walls(west).east + 0.1);
    const dark = (s: StormScan) => {
      let [sum, at] = [0, 0];
      for (let j = 0; j < s.size[1]; j++) for (let i = 0; i < s.size[0]; i++) ((v) => ((sum += v), (at += v * (i - 95.5))))(s.floor[4 * (j * s.size[0] + i)]!);
      return at / sum;
    };
    expect(dark(east)).toBeLessThan(dark(west) - 4);
  });
  it("knows where it stands: where its stronger rain comes down, and how far that reaches", () => {
    const s = stormScan(tower([0.5, 1.5, 2.5, 3.5], 50), options)!;
    const at = (i: number, j: number) => s.floor[4 * (j * s.size[0] + i) + 1]!;
    expect(at(96, 96)).toBeGreaterThan(200);
    expect(at(96 + 40, 96)).toBe(0);
    // The ground is cleared a few kilometers around it, softly, and no further.
    const clear = (i: number) => s.floor[4 * (96 * s.size[0] + i) + 2]!;
    expect(clear(96)).toBeGreaterThan(clear(96 + 20));
    expect(clear(96 + 20)).toBeGreaterThan(0);
    expect(clear(96 + 60)).toBe(0);
    expect(s.reachM).toBeGreaterThan(1_000);
    expect(s.reachM).toBeLessThan(5_000);
    // Weak rain alone is no place where a storm stands.
    expect(Math.max(...stormScan(tower([0.5, 1.5], 25), options)!.floor.filter((_, k) => k % 4 === 1))).toBe(0);
  });
  it("knows of every cell with echo which block to look into", () => {
    const s = stormScan(tower([0.5, 10]), options)!;
    const [cx, cy, cz] = coarseSize(s.size);
    expect(s.coarse.length).toBe(cx * cy * cz);
    for (const { i, j, k } of onMap(s)) expect(s.coarse[(Math.floor(k / COARSE) * cy + Math.floor(j / COARSE)) * cx + Math.floor(i / COARSE)]).toBe(255);
    expect(s.coarse.filter((v) => !v).length).toBeGreaterThan(s.coarse.length / 2);
  });
  it("has the radar's own colors", () => {
    const { palette } = stormScan(tower([0.5]), options)!;
    for (const { value, color } of DECODED_SCALES.ref.stops.filter((c) => c.value >= 20 && c.value < TOP_DBZ)) {
      const at = Math.round((value / TOP_DBZ) * 255);
      const near = [at - 1, at, at + 1].map((k) => Math.max(...[1, 3, 5].map((c, n) => Math.abs(palette[4 * k + n]! - parseInt(color.slice(c, c + 2), 16)))));
      expect(Math.min(...near), color).toBeLessThan(30);
    }
  });
  it("finds a place on the map and back", () => {
    const { x, y } = mercator(FOCUS);
    const [lat, lon] = placeOn(x, y);
    expect(lat).toBeCloseTo(FOCUS.lat, 9);
    expect(lon).toBeCloseTo(FOCUS.lon, 9);
  });
  it("says that the storm may be taller where the steepest beam still saw it, and only there", () => {
    expect(stormScan(tower([0.5, 4]), options)!.top.more).toBe(true);
    expect(stormScan([...tower([0.5, 4]), sweep(19.5, () => null)], options)!.top.more).toBe(false);
  });
  it("tells how far the radar is and how high its lowest beam passes", () => {
    const s = stormScan(tower([0.5]), options)!;
    expect(s.awayKm).toBeCloseTo(40, 1);
    expect(s.lowestKm).toBeCloseTo(0.35 + 0.094, 2);
  });
  it("has no lone specks, and nothing at all without a storm", () => {
    const speck = sweep(0.5, (az, km) => (Math.abs(az - 260) < 0.5 && Math.abs(km - 30) < 0.3 ? 40 : null));
    expect(stormScan([speck], options)).toBeNull();
    expect(stormScan([sweep(0.5, () => null)], options)).toBeNull();
  });
  it("finds a storm in the coarse scans of before 2008 too, of one degree and one kilometer", () => {
    const old = (elevation: number): Sweep => {
      const [nRadials, nGates] = [360, 150];
      const data = new Uint8Array(nRadials * nGates);
      for (let r = 0; r < nRadials; r++) for (let g = 0; g < nGates; g++) if (Math.abs(r + 0.5 - 272) < 4 && Math.abs(g + 0.5 - 40) < 3) data[r * nGates + g] = 50 * 2 + 66;
      return { ...sweep(elevation, () => null), nRadials, nGates, firstGateKm: 0.5, gateKm: 1, azStart: Float32Array.from({ length: nRadials }, (_, i) => i), azWidth: new Float32Array(nRadials).fill(1), data };
    };
    expect(stormScan([old(0.5)], options)?.top.km).toBeGreaterThan(0.5);
  });
  /** Round storms over the land, each to its own height over the sea. */
  const ALL = [0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4, 5.1, 6.4, 8, 10, 12.5, 15.6, 19.5];
  const scene = (all: { km: number; az: number; wide: number; top: number; dbz: number }[]) =>
    ALL.map((e) =>
      sweep(e, (az, km) => {
        const hit = all.find((s) => Math.hypot(km * Math.sin(((az - s.az) * Math.PI) / 180), km * Math.cos(((az - s.az) * Math.PI) / 180) - s.km) < s.wide && beamAt(km * Math.cos((e * Math.PI) / 180), e) < s.top);
        return hit?.dbz ?? null;
      }),
    );
  it("tells the height of the storm asked for, and not of a taller one beside it", () => {
    const low = { km: 60, az: 272, wide: 6, top: 5, dbz: 48 };
    for (const beside of [94, 90]) {
      const s = stormScan(scene([low, { km: beside, az: 272, wide: 5, top: 15, dbz: 55 }]), { ...options, focus: destination(RADAR, 272, 60), radiusKm: 36 })!;
      expect(s.own).toBe(true);
      expect(s.top.km).toBeLessThan(5.1);
      expect(s.top.km).toBeGreaterThan(4);
      expect(s.heavy).toBeNull();
    }
  });
  it("says \"at least\" of a storm too near the radar, whatever stands further out", () => {
    const o = { ...options, focus: destination(RADAR, 272, 5), radiusKm: 36 };
    const near = { km: 5, az: 272, wide: 4, top: 15, dbz: 55 };
    const s = stormScan(scene([near, { km: 30, az: 272, wide: 5, top: 9, dbz: 45 }]), o)!;
    expect(s.top.more).toBe(true);
    expect(s.heavy?.more).toBe(true);
    expect(s.top.km).toBeLessThan(4);
  });
  it("says so when nothing is where the storm should be", () => {
    const s = stormScan(scene([{ km: 60, az: 272, wide: 5, top: 9, dbz: 45 }]), { ...options, focus: destination(RADAR, 272, 40), radiusKm: 36 })!;
    expect(s.own).toBe(false);
    expect(s.top.km).toBeGreaterThan(7);
  });
  it("draws its line around all strong rain, far from a radar on a mountain too, and leaves it open where only the picture ends", () => {
    // A long line of storms away from a radar 2,280 m up; the block is 100 km out.
    const wall = ALL.map((e) => ({ ...sweep(e, (az, km) => (Math.abs(az - 272) < 8 && km > 60 ? 52 : null)), heightM: 2280 }));
    const s = stormScan(wall, { ...options, focus: destination(RADAR, 272, 100), radiusKm: 36 })!;
    const [nx, ny] = s.size;
    const row = Array.from({ length: nx }, (_, i) => s.floor.subarray(4 * ((ny / 2) * nx + i)).slice(0, 4));
    const middle = row.filter((_, i) => Math.abs(i + 0.5 - nx / 2) * s.stepM < 34_000);
    // Over the line's level all along it, where the picture has faded nearly away as well.
    expect(Math.min(...middle.map((p) => p[1]!))).toBeGreaterThan(0.35 * 255);
    expect(row[nx / 2]![3]).toBe(255);
    expect(row[Math.round(nx / 2 + 33_000 / s.stepM)]![3]).toBeLessThan(70);
  });
  it("says the same of a storm that's drawn coarser", () => {
    const [fine, coarse] = [stormScan(tower([0.5, 10]), options)!, stormScan(tower([0.5, 10]), { ...options, across: 64 })!];
    expect(coarse.cells.length).toBeLessThan(fine.cells.length);
    expect([coarse.top, coarse.heavy]).toEqual([fine.top, fine.heavy]);
  });
});
