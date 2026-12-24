import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ownServes, readOwn } from "../src/lib/own-forecast";
import { readTile } from "./heights";
import { clockAt, codeOf, makeForecast, type Part } from "./place";
import { HOUR } from "./series";

const NOW = Date.UTC(2026, 6, 15, 14, 30);
const BEGAN = Date.UTC(2026, 6, 15, 12) / 1000;
const ZONE = "America/Chicago";

/** A run with a warm afternoon each day, wind to match, and rain on the second evening. */
function run(began: number, last = 264): Part {
  const hours = Array.from({ length: last }, (_, i) => i + 1).filter((h) => h <= 36 || (h % 3 === 0 && (h <= 192 || h % 6 === 0)));
  const steps = (make: (h: number) => number, every = 1, from = 1) => new Map(hours.filter((h) => h % every === 0 && h >= from).map((h) => [h, make(h)] as const));
  // Warmest at 21 UTC, 4 PM in Chicago.
  const day = (h: number) => Math.cos((((began / HOUR + h) % 24) - 21) * (Math.PI / 12));
  const wet = (h: number) => h > 36 && h <= 42;
  return {
    began,
    fields: new Map<string, Map<number, number>>([
      ["temp", steps((h) => 25 + 7 * day(h))],
      ["dew", steps(() => 16)],
      ["wind", steps((h) => 4 + 3 * day(h))],
      ["wind80", steps((h) => 6 + 3 * day(h))],
      ["dir", steps(() => 200)],
      ["gust", steps((h) => 7 + 5 * day(h))],
      ["cloud", steps(() => 30)],
      ["rain1", steps(() => 0)],
      ["pop1", new Map(hours.filter((h) => h <= 36).map((h) => [h, 2]))],
      ["rain6", steps((h) => (wet(h) ? 12 : 0), 6)],
      ["pop6", steps((h) => (wet(h) ? 80 : 5), 6)],
      ["pop12", steps((h) => (wet(h) || wet(h - 6) ? 85 : 6), 6, 12)],
      ["storm6", steps((h) => (wet(h) ? 60 : 0), 6)],
    ]),
  };
}
const place = { lat: 41.98, lon: -87.9, elevation: 200, ground: { blend: 200, hrrr: 200 }, ...clockAt(ZONE, NOW / 1000) };
const f = makeForecast(place, [run(BEGAN)], null, NOW);

describe("a place's forecast", () => {
  it("has the hours and days the app asks Open-Meteo for", () => {
    expect(f.daily.time).toHaveLength(11);
    expect(f.hourly.time).toHaveLength(264);
    expect(f.hourly.time[0]).toBe(Date.UTC(2026, 6, 14, 5) / 1000);
    for (const s of [...Object.values(f.hourly), ...Object.values(f.daily)]) expect([11, 264]).toContain(s.length);
    // To the end of the last day.
    expect(f.hourly.temp.at(-1)).not.toBeNull();
    expect(readOwn(JSON.parse(JSON.stringify({ ...f, run: BEGAN * 1000 })), NOW).daily.time).toHaveLength(11);
  });
  it("agrees with itself: a day's figures are those of its hours", () => {
    for (let k = 2; k < 11; k++) {
      const idx = f.hourly.time.flatMap((t, i) => (t >= f.daily.time[k]! && t < (f.daily.time[k + 1] ?? Infinity) ? [i] : []));
      const of = (s: (number | null)[]) => idx.map((i) => s[i]!);
      expect(Math.max(...of(f.hourly.temp))).toBeCloseTo(f.daily.tMax[k]!, 6);
      expect(Math.min(...of(f.hourly.temp))).toBeCloseTo(f.daily.tMin[k]!, 6);
      expect(Math.max(...of(f.hourly.wind10))).toBeLessThanOrEqual(f.daily.windMax[k]!);
      expect(Math.max(...of(f.hourly.gust10))).toBeCloseTo(f.daily.gustMax[k]!, 6);
      idx.forEach((i) => expect(f.hourly.gust10[i]!).toBeGreaterThanOrEqual(f.hourly.wind10[i]!));
      idx.forEach((i) => expect(f.hourly.dewPoint[i]!).toBeLessThanOrEqual(f.hourly.temp[i]!));
    }
  });
  it("puts the rain where it falls", () => {
    // 6 PM to midnight UTC on the 16th and 17th: hour 42 ends at 6 UTC on the 17th, 1 AM in Chicago.
    const total = f.hourly.precip.reduce<number>((a, b) => a + (b ?? 0), 0);
    expect(total).toBeCloseTo(12, 6);
    expect(f.daily.precipSum[2]! + f.daily.precipSum[3]!).toBeCloseTo(12, 6);
    expect(f.daily.code[2]).toBe(95);
    expect(f.daily.precipProbMax[2]!).toBeGreaterThan(70);
    expect(f.daily.code[5]).toBe(1);
  });
  it("moves temperatures to the height of the place", () => {
    const valley = makeForecast({ ...place, ground: { blend: 1200, hrrr: 1200 }, elevation: 200 }, [run(BEGAN)], null, NOW);
    // 1000 m below the grid's ground: warmer by day, and the cold stays at night.
    expect(valley.daily.tMax[4]! - f.daily.tMax[4]!).toBeCloseTo(4.9, 1);
    expect(valley.daily.tMin[4]! - f.daily.tMin[4]!).toBeCloseTo(0, 1);
    const idx = valley.hourly.time.flatMap((t, i) => (t >= f.daily.time[4]! && t < f.daily.time[5]! ? [i] : []));
    expect(Math.max(...idx.map((i) => valley.hourly.temp[i]!))).toBeCloseTo(valley.daily.tMax[4]!, 6);
  });
  it("knows the hours gone by from older runs, and leaves them empty without", () => {
    const i = f.hourly.time.indexOf(BEGAN - 5 * HOUR);
    expect(f.hourly.temp[i]).toBeNull();
    const older = makeForecast(place, [run(BEGAN), run(BEGAN - 12 * HOUR, 12)], null, NOW);
    expect(older.hourly.temp[i]).not.toBeNull();
    expect(older.hourly.temp[60]).toBe(f.hourly.temp[60]);
  });
  it("counts the hours of the days the clocks change", () => {
    const spring = clockAt(ZONE, Date.UTC(2026, 2, 7, 18) / 1000).midnights;
    expect(spring.slice(1).map((t, k) => (t - spring[k]!) / HOUR).slice(0, 4)).toEqual([24, 24, 23, 24]);
  });
});

describe("an hour's icon", () => {
  const dry = { cloud: 10, pop: 5, storm: 0, rain: 0, snow: 0, ice: 0, temp: 20, vis: 16000 };
  it("goes with the chance", () => {
    expect(codeOf(dry)).toBe(0);
    expect(codeOf({ ...dry, pop: 15, rain: 5 })).toBe(0);
    expect(codeOf({ ...dry, pop: 70 })).toBe(61);
    expect(codeOf({ ...dry, pop: 70, rain: 5 })).toBe(65);
    expect(codeOf({ ...dry, pop: 45, storm: 45 })).toBe(95);
    expect(codeOf({ ...dry, vis: 300 })).toBe(45);
  });
  it("puts ice before snow, and snow before rain", () => {
    expect(codeOf({ ...dry, pop: 90, temp: -1, rain: 3, snow: 1, ice: 0.4 })).toBe(66);
    expect(codeOf({ ...dry, pop: 90, temp: -1, rain: 3, snow: 1 })).toBe(73);
  });
});

it("is served in the 48 states only", () => {
  expect(ownServes("own", place.lat, place.lon, "https://own.example")).toBe(true);
});

it("reads the heights out of a tile, whatever the rows are packed with", () => {
  const height = (x: number, y: number) => 10 * y + x;
  const line = 256 * 3;
  const plain = Array.from({ length: 256 }, (_, y) => Array.from({ length: 256 }, (_, x) => [(height(x, y) + 32768) >> 8, (height(x, y) + 32768) & 255, 0]).flat());
  const raw = plain.flatMap((row, y) => {
    const up = plain[y - 1] ?? new Array<number>(line).fill(0);
    const filter = y % 5;
    const guess = (i: number) => {
      const [a, b, c] = [row[i - 3] ?? 0, up[i]!, i >= 3 ? up[i - 3]! : 0];
      const p = a + b - c;
      const [da, db, dc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      return [0, a, b, (a + b) >> 1, da <= db && da <= dc ? a : db <= dc ? b : c][filter]!;
    };
    return [filter, ...row.map((v, i) => (v - guess(i)) & 255)];
  });
  const be = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255];
  const chunk = (id: string, body: ArrayLike<number>) => [...be(body.length), ...new TextEncoder().encode(id), ...Array.from(body), 0, 0, 0, 0];
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [...be(256), ...be(256), 8, 2, 0, 0, 0]), ...chunk("IDAT", deflateSync(Uint8Array.from(raw))), ...chunk("IEND", [])]);
  const tile = readTile(png);
  for (const [x, y] of [[0, 0], [255, 1], [17, 2], [200, 203], [255, 254]] as const) expect(tile[y * 256 + x]).toBe(height(x, y));
});
