import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { feelsLike, humidity, pressureAt, uvIndex, windAt } from "./air";
import { FIELDS, lineFor } from "./fields";
import { insideOutline } from "../src/lib/us-outline-exact";
import { fromPoint, keptSquares, NX, NY, POINTS, toPoint } from "./grid";
import { readIndex } from "./index-file";
import { fileOf, hoursOf, NONE, packSquare } from "./load";
import { amounts, chances, HOUR, onHours } from "./series";
import { around, unpackSquare } from "./store";

const F = (c: number) => c * 1.8 + 32;
const C = (f: number) => (f - 32) / 1.8;

describe("the grid", () => {
  it("finds its corners and comes back", () => {
    // The lower left one, as the files give it.
    const [i, j] = toPoint(19.229, -126.2766);
    expect([i, j].map(Math.abs).every((v) => v < 1e-6)).toBe(true);
    const [lat, lon] = fromPoint(1234, 567);
    const [x, y] = toPoint(lat, lon);
    expect(x).toBeCloseTo(1234, 6);
    expect(y).toBeCloseTo(567, 6);
    const [north] = fromPoint(NX - 1, NY - 1);
    expect(north).toBeGreaterThan(54);
  });
  it("keeps what is in the 48 states and nothing far outside", () => {
    expect(keptSquares().length).toBeGreaterThan(20_000);
    expect(keptSquares().length).toBeLessThan(23_000);
    // All over the country, coasts and borders too.
    let places = 0;
    for (let lat = 24.4; lat < 49.5; lat += 0.41) for (let lon = -124.9; lon < -66.8; lon += 0.53) if (insideOutline(lat, lon) && ++places && !around(lat, lon)) expect([lat, lon]).toBeNull();
    expect(places).toBeGreaterThan(3000);
    for (const [lat, lon] of [[47.6, -122.33], [25.77, -80.19], [44.8, -66.98], [32.7, -117.16], [48.99, -95.15]] as const) {
      const near = around(lat, lon)!;
      expect(near.reduce((n, p) => n + p.share, 0)).toBeCloseTo(1, 9);
    }
    expect(around(51.05, -114.07)).toBeNull();
    expect(around(0, 0)).toBeNull();
  });
});

describe("the files", () => {
  const at13 = Date.UTC(2026, 11, 23, 13);
  it("names them, and asks for the full ones", () => {
    expect(fileOf(at13, 5)).toBe("https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20261223/13/core/blend.t13z.core.f005.co.grib2");
    // Only the files at 0, 6, 12 and 18 UTC have everything that far out.
    expect(hoursOf(at13).at(-1)).toBe(263);
    expect(hoursOf(Date.UTC(2026, 11, 23, 12)).at(-1)).toBe(264);
    // As NOAA's folders have them: 00 and 12 UTC go on every third hour to 192, 03 UTC to 189.
    expect(hoursOf(Date.UTC(2026, 11, 23, 12)).slice(-15, -11)).toEqual([186, 189, 192, 198]);
    expect(hoursOf(Date.UTC(2026, 11, 23, 3)).slice(-15, -11)).toEqual([183, 186, 189, 195]);
  });
  it("reads an index, the first of two alike", () => {
    const index = readIndex("1:0:d=2026122312:TMP:2 m above ground:12 hour fcst:\n2:100:d=2026122312:TMP:2 m above ground:12 hour fcst:ens std dev\n3:250:d=2026122312:APCP:surface:6-12 hour acc fcst:\n4:300:d=2026122312:END:\n");
    expect(index.get(lineFor(FIELDS.find((f) => f.id === "temp")!, 12))).toEqual([0, 99]);
    expect(index.get(lineFor(FIELDS.find((f) => f.id === "rain6")!, 12))).toEqual([250, 299]);
  });
  it("packs a square and gives it back", () => {
    const steps = 7;
    const values = Int16Array.from({ length: POINTS * steps }, (_, i) => (i % 50 === 0 ? NONE : i % 51 === 0 ? 32767 : Math.round(300 * Math.sin(i / 9))));
    expect(unpackSquare(inflateRawSync(packSquare(values, steps)), steps)).toEqual(values);
    expect(() => unpackSquare(inflateRawSync(deflateRawSync(new Uint8Array(10))), steps)).toThrow();
  });
});

describe("hours between the steps", () => {
  const began = Date.UTC(2026, 11, 23, 12) / 1000;
  const time = Array.from({ length: 49 }, (_, i) => began + i * HOUR);
  it("goes through the steps, and nowhere past them", () => {
    const s = onHours(new Map([[1, 10], [2, 12], [3, 11], [6, 5], [9, 8]]), began, time, true);
    expect(s[0]).toBeNull();
    expect([s[1], s[2], s[3], s[6], s[9]]).toEqual([10, 12, 11, 5, 8]);
    expect(s[4]!).toBeLessThan(11);
    expect(s[4]!).toBeGreaterThan(5);
    expect(s[10]).toBeNull();
  });
  it("doesn't bridge a gap", () => {
    expect(onHours(new Map([[1, 0], [12, 11]]), began, time)[5]).toBeNull();
  });
  it("has each amount once", () => {
    const one = new Map([1, 2, 3, 4, 5, 6, 9, 12].map((h) => [h, 1]));
    const s = amounts(one, new Map([[6, 6], [12, 12]]), began, time);
    expect(s.slice(1, 7)).toEqual([1, 1, 1, 1, 1, 1]);
    // Only two of these six hours have their own: the total is shared out instead.
    expect(s.slice(7, 13)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(s[13]).toBeNull();
  });
  it("counts the six hours on the clock, not from the run's start", () => {
    const at13 = began + HOUR;
    const s = chances(new Map([[1, 40]]), new Map([[5, 70], [11, 20]]), at13, time);
    expect(s.slice(1, 7)).toEqual([null, 40, 70, 70, 70, 70]);
    expect(s[7]).toBe(20);
  });
});

describe("what is worked out", () => {
  it("follows the Weather Service's tables", () => {
    expect(F(feelsLike(C(0), 60, 15 / 2.23694))).toBeCloseTo(-19, 0);
    expect(F(feelsLike(C(90), 70, 2))).toBeCloseTo(106, 0);
    expect(feelsLike(18, 60, 5)).toBe(18);
  });
  it("stays within reason", () => {
    expect(humidity(20, 20)).toBe(100);
    expect(humidity(30, 10)).toBeCloseTo(29, 0);
    // Denver's usual pressure is about 840 hPa.
    expect(pressureAt(1013, 1609, 10)).toBeGreaterThan(825);
    expect(pressureAt(1013, 1609, 10)).toBeLessThan(845);
    const noon = Date.UTC(2026, 5, 21, 19) / 1000;
    expect(uvIndex(noon, 33.4, -112, 340, 300, 0)).toBeGreaterThan(10);
    expect(uvIndex(noon, 33.4, -112, 340, 300, 0)).toBeLessThan(13);
    expect(uvIndex(noon + 12 * HOUR, 33.4, -112, 340, 300, 0)).toBe(0);
    expect(windAt(120, 5, 8)).toBeGreaterThan(8);
    expect(windAt(180, 5, 4)).toBe(4);
  });
});
