import { describe, expect, it } from "vitest";
import { MercatorCoordinate } from "maplibre-gl";
import { bearingDeg, destination, haversineKm } from "../geo";
import type { Sweep } from "./nexrad/sweep";
import { DECODED_SCALES } from "./scales";
import { BEAM_RAD, stormScan, type StormScan } from "./volume-over-map";

const RADAR = { lat: 35.3331, lon: -97.2775 };
/** Half-degree radials and gates of 250 m; `echo` says what a gate shows, dBZ. */
function sweep(elevation: number, echo: (az: number, km: number) => number | null): Sweep {
  const [nRadials, nGates] = [720, 600];
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < nGates; g++) data[r * nGates + g] = ((v) => (v == null ? 0 : v * 2 + 66))(echo(r / 2 + 0.25, 0.125 + g / 4));
  const table = Float32Array.from({ length: 256 }, (_, i) => (i < 2 ? NaN : (i - 66) / 2));
  return { ...RADAR, heightM: 388, time: 0, elevation, nRadials, nGates, firstGateKm: 0.125, gateKm: 0.25, azStart: Float32Array.from({ length: nRadials }, (_, i) => i / 2), azWidth: new Float32Array(nRadials).fill(0.5), data, table, special: [] };
}
/** Where the map itself (MapLibre) says a point of the storm is. */
function onMap(s: StormScan, i: number) {
  const o = MercatorCoordinate.fromLngLat([s.origin.lon, s.origin.lat]);
  const m = o.meterInMercatorCoordinateUnits();
  const c = new MercatorCoordinate(o.x + s.positions[3 * i]! * m, o.y + s.positions[3 * i + 1]! * m, s.positions[3 * i + 2]! * m);
  const { lng, lat } = c.toLngLat();
  return { lat, lon: lng, height: c.toAltitude() };
}
const FOCUS = destination(RADAR, 272, 40);
const options = { focus: FOCUS, radiusKm: 30, threshold: 20, scale: DECODED_SCALES.ref };
/** A tower 4 km deep and 10 degrees wide around 40 km west, on these beams. */
const tower = (elevations: number[], dbz = 50) => elevations.map((e) => sweep(e, (az, km) => (Math.abs(az - 272) < 5 && Math.abs(km - 40) < 2 ? dbz : null)));

describe("a storm over the map", () => {
  it("stands where the radar saw it, as high as the beam was", () => {
    const s = stormScan(tower([10]), options)!;
    expect(s.count).toBe(20 * 16);
    for (let i = 0; i < s.count; i += 7) {
      const p = onMap(s, i);
      const away = haversineKm(RADAR, p);
      expect(Math.abs(bearingDeg(RADAR, p) - 272)).toBeLessThan(5.01);
      expect(away).toBeGreaterThan(37.2);
      expect(away).toBeLessThan(41.5);
      // Straight up from the 4/3 earth's own sum: the slant way out, squared over its width, and the beam's rise.
      const [a, e] = [(4 / 3) * 6371.0088, (10 * Math.PI) / 180];
      const slant = (a * Math.sin(away / a)) / Math.cos(e + away / a);
      expect(p.height / 1000).toBeCloseTo(0.388 + Math.sqrt(slant ** 2 + a ** 2 + 2 * slant * a * Math.sin(e)) - a, 1);
    }
  });
  it("is as tall on the map as it's wide: one scale up and along the ground", () => {
    const s = stormScan(tower([0.5, 10]), options)!;
    const all = Array.from({ length: s.count }, (_, i) => onMap(s, i));
    const [low, high] = [all.reduce((a, b) => (b.height < a.height ? b : a)), all.reduce((a, b) => (b.height > a.height ? b : a))];
    expect((high.height - low.height) / 1000).toBeGreaterThan(6);
    expect(s.top.km).toBeCloseTo(high.height / 1000, 1);
  });
  it("draws each gate as tall as the beam was, and leaves what no beam saw open", () => {
    const s = stormScan(tower([2, 8]), options)!;
    const heights = Array.from({ length: s.count }, (_, i) => [onMap(s, i).height, s.sizes[i]!] as const);
    for (const [, size] of heights) expect(size / (40_000 * BEAM_RAD)).toBeCloseTo(1, 0);
    // Between 2 and 8 degrees, 40 km out, are over 3 km that nobody looked at.
    const middle = 388 + 40_000 * Math.sin((5 * Math.PI) / 180);
    expect(heights.some(([h, size]) => Math.abs(h - middle) < size / 2 + 1000)).toBe(false);
  });
  it("works out what's between two beams close to each other, marks it, and stays between them", () => {
    const s = stormScan([tower([2], 40)[0]!, tower([4], 60)[0]!], options)!;
    const made = Array.from({ length: s.count }, (_, i) => i).filter((i) => !s.looks[3 * i]);
    expect(made.length).toBeGreaterThan(0);
    const measured = Array.from({ length: s.count }, (_, i) => i).filter((i) => s.looks[3 * i]).map((i) => onMap(s, i).height);
    for (const i of made) {
      expect(onMap(s, i).height).toBeGreaterThan(Math.min(...measured));
      expect(onMap(s, i).height).toBeLessThan(Math.max(...measured));
      expect(s.values[i]!).toBeGreaterThan(40);
      expect(s.values[i]!).toBeLessThan(60);
    }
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
  it("says the same of a storm where fewer points are drawn", () => {
    const [many, few] = [stormScan(tower([0.5, 10]), options)!, stormScan(tower([0.5, 10]), { ...options, maxPoints: 100 })!];
    expect(few.count).toBeLessThan(many.count);
    expect([few.top, few.heavyKm]).toEqual([many.top, many.heavyKm]);
  });
  it("is the whole storm with half of its points as well", () => {
    const s = stormScan(tower([0.5, 10]), options)!;
    const high = (n: number) => Array.from({ length: n }, (_, i) => s.positions[3 * i + 2]!).filter((z) => z > 3000).length / n;
    expect(high(s.count / 2)).toBeCloseTo(high(s.count), 1);
    expect(high(s.count / 8)).toBeCloseTo(high(s.count), 1);
  });
});
