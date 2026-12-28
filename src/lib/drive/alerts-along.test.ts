import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { geometryContains, haversineKm, type PolygonalGeometry } from "../geo";
import { alertsAlong, type DrivePoint, slackMs } from "./alerts-along";

const LEAVE = Date.UTC(2026, 11, 24, 14);
const HOUR = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const alert = (geometry: PolygonalGeometry | null, extra: Partial<WeatherAlert> = {}) => ({ id: "a", event: "Tornado Warning", effective: iso(LEAVE - HOUR), expires: iso(LEAVE + 24 * HOUR), ends: null, geometry, ...extra }) as WeatherAlert;
const box = (w: number, s: number, e: number, n: number): number[][] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
/** Straight east along 40° N, 100 km an hour. */
const KM = 111.19 * Math.cos((40 * Math.PI) / 180);
const east = (km: number, corners = 2): DrivePoint[] => Array.from({ length: corners }, (_, i) => [40, -100 + ((km * i) / (corners - 1)) / KM, (km * i * 36) / (corners - 1), (km * i) / (corners - 1)]);
const lon = (km: number) => -100 + km / KM;

/** The slow way: every 100 m, with the app's own point in polygon. Nothing it finds may be missing. */
function slow(line: readonly DrivePoint[], a: WeatherAlert): number[] {
  const hits: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil((haversineKm({ lat: p[0], lon: p[1] }, { lat: q[0], lon: q[1] }) * 1000) / 100));
    for (let j = 0; j <= n; j++) {
      const [la, lo, t, km] = [0, 1, 2, 3].map((k) => p[k]! + ((q[k]! - p[k]!) * j) / n) as [number, number, number, number];
      const at = LEAVE + t * 1000;
      if (at + slackMs(t) >= Date.parse(a.effective) && at - slackMs(t) < Date.parse(a.ends ?? a.expires) && geometryContains(a.geometry, { lat: la, lon: lo })) hits.push(km);
    }
  }
  return hits;
}

describe("alerts along a drive", () => {
  it("finds a small warning between two corners of a long straight road", () => {
    const small = alert({ type: "Polygon", coordinates: [box(lon(151), 39.99, lon(154), 40.01)] });
    const [found] = alertsAlong(east(300), LEAVE, [small]);
    expect(found!.parts).toHaveLength(1);
    expect(found!.parts[0]!.from).toBeGreaterThan(147);
    expect(found!.parts[0]!.from).toBeLessThanOrEqual(151);
    expect(found!.parts[0]!.to).toBeGreaterThanOrEqual(154);
    expect(found!.parts[0]!.to).toBeLessThan(158);
  });

  it("counts one that ends just beside the road, and not one further off", () => {
    const beside = (km: number) => alert({ type: "Polygon", coordinates: [box(lon(50), 40 + km / 111.19, lon(60), 41)] });
    expect(alertsAlong(east(100), LEAVE, [beside(1.5)])).toHaveLength(1);
    expect(alertsAlong(east(100), LEAVE, [beside(3)])).toHaveLength(0);
  });

  it("only counts what's in effect when they're there, give or take half an hour or more", () => {
    const there = (from: number, to: number) => alertsAlong(east(300), LEAVE, [alert({ type: "Polygon", coordinates: [box(lon(200), 39, lon(210), 41)] }, { effective: iso(LEAVE + from * HOUR), expires: iso(LEAVE + to * HOUR) })]).length;
    expect(there(-1, 1)).toBe(0); // over an hour before they come
    expect(there(-1, 1.7)).toBe(1);
    expect(there(2.4, 5)).toBe(1); // begins shortly after
    expect(there(3, 5)).toBe(0);
  });

  it("goes by the onset of one sent ahead of time, and by its end rather than when the message expires", () => {
    const area: PolygonalGeometry = { type: "Polygon", coordinates: [box(lon(0), 39, lon(10), 41)] };
    expect(alertsAlong(east(100), LEAVE, [alert(area, { onset: iso(LEAVE + 9 * HOUR) })])).toHaveLength(0);
    expect(alertsAlong(east(100), LEAVE, [alert(area, { expires: iso(LEAVE - HOUR), ends: iso(LEAVE + HOUR) })])).toHaveLength(1);
  });

  it("leaves out a hole, takes two parts apart, and joins polygons that overlap", () => {
    const holed = alert({ type: "Polygon", coordinates: [box(lon(20), 39, lon(120), 41), box(lon(50), 39.5, lon(90), 40.5)] });
    expect(alertsAlong(east(200), LEAVE, [holed])[0]!.parts.map((p) => [p.from, p.to].map((v) => Math.round(v / 10)))).toEqual([[2, 5], [9, 12]]);
    const twice = alert({ type: "MultiPolygon", coordinates: [[box(lon(20), 39, lon(80), 41)], [box(lon(40), 39, lon(60), 41)]] });
    expect(alertsAlong(east(200), LEAVE, [twice])[0]!.parts).toHaveLength(1);
  });

  it("finds what lies over one place alone", () => {
    expect(alertsAlong([[40, -100, 0, 0]], LEAVE, [alert({ type: "Polygon", coordinates: [box(-101, 39, -99, 41)] })])).toHaveLength(1);
  });

  it("says nothing of one without an outline, and doesn't fail on it", () => {
    expect(alertsAlong(east(100), LEAVE, [alert(null)])).toEqual([]);
  });

  it("misses nothing that looking every 100 m finds, on 400 ragged outlines", () => {
    let seed = 5;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let found = 0;
    for (let k = 0; k < 400; k++) {
      const [cx, cy, size] = [-100 + rnd() * 5, 39 + rnd() * 2, 0.02 + rnd() ** 3 * 1.5];
      const corners = 3 + Math.floor(rnd() * 200);
      const ring = Array.from({ length: corners }, (_, i) => {
        const r = size * (0.4 + 0.6 * rnd());
        return [cx + r * Math.cos((i / corners) * 2 * Math.PI), cy + r * Math.sin((i / corners) * 2 * Math.PI)];
      });
      const a = alert({ type: "Polygon", coordinates: [[...ring, ring[0]!]] }, { effective: iso(LEAVE + (rnd() * 4 - 3) * HOUR), expires: iso(LEAVE + (1 + rnd() * 5) * HOUR) });
      let [la, lo, km] = [39 + rnd() * 2, -100, 0];
      const line: DrivePoint[] = [[la, lo, 0, 0]];
      while (km < 450) {
        const next: [number, number] = [la + (rnd() - 0.5) * 0.3, lo + rnd() * 0.4];
        km += haversineKm({ lat: la, lon: lo }, { lat: next[0], lon: next[1] });
        [la, lo] = next;
        line.push([la, lo, km * 36, km]);
      }
      const hits = slow(line, a);
      const parts = alertsAlong(line, LEAVE, [a])[0]?.parts ?? [];
      for (const h of hits) expect(parts.some((p) => h >= p.from - 0.11 && h <= p.to + 0.11), `outline ${k}, km ${h}`).toBe(true);
      if (hits.length) found++;
    }
    expect(found).toBeGreaterThan(60);
  });
});

describe("over the water", () => {
  const over = (line: readonly DrivePoint[], ...zones: PolygonalGeometry[]) => alertsAlong(line, LEAVE, zones.map((g, i) => alert(g, { id: `${i}` })), true).map((x) => [x.alert.id, x.parts.length]);
  const zone = (from: number, to: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [box(lon(from), 39.9, lon(to), 40.1)] });

  it("finds a bridge just over 2 km wherever the way begins, and no road that's over it for less", () => {
    for (let start = 3; start < 4; start += 0.07) {
      expect([start, over(east(20), zone(start, start + 2.1))]).toEqual([start, [["0", 1]]]);
      expect([start, over(east(20), zone(start, start + 1.7))]).toEqual([start, []]);
    }
  });

  it("finds one that two zones share, each with less than that", () => {
    expect(over(east(20), zone(5, 6.3), zone(6.3, 7.5))).toEqual([["0", 1], ["1", 1]]);
    // Not two short ones with land between them.
    expect(over(east(20), zone(5, 6.3), zone(8, 9.2))).toEqual([]);
  });
});
