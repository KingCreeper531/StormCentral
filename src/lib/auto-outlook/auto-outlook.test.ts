import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { OutlookFeature, WeatherAlert } from "../api/types";
import { parseAutoOutlook } from "../feeds/auto-outlook";
import { pointInRing } from "../geo";
import "../i18n/all";
import { translator } from "../i18n/core";
import { ES } from "../i18n/es";
import { formatters, UNIT_PRESETS } from "../weather/units";
import { DEFAULT_RADAR, normalizeRadar } from "@/store/app-store";
import { groups, MIN_SQUARES, outline } from "./areas";
import { gauss, top } from "./fields";
import { readGrib2 } from "./grib2";
import { COLS, fromPoint, middleOf, NX, ROWS, squareOf, toPoint } from "./grid";
import { officialFor, spcRisk } from "./official";
import type { AutoArea, AutoOutlook } from "./types";
import { currentAreas, mainKinds, outlookWords, tenths } from "./words";

const HOUR = 3_600_000;
const RUN = Date.parse("2026-05-12T21:00:00Z");
const iso = (h: number) => new Date(RUN + h * HOUR).toISOString();
const square = (n: number) => Array.from({ length: n * n }, (_, i) => 80 * COLS + 120 + (i % n) + Math.floor(i / n) * COLS);

const area = (over: Partial<AutoArea> = {}): AutoArea => ({
  id: "2026-05-12T21-1",
  ring: outline(square(9)),
  km2: 26_000,
  states: [
    { code: "OK", part: "ne" },
    { code: "KS", part: "s" },
  ],
  chance: { any: 0.86, tornado: 0.21, hail: 0.55, wind: 0.74 },
  place: { middle: 0.24, most: 0.56 },
  air: { cape: [1500, 2400, 3150], cin: [-90, -60, -20], shear: [14, 18, 21], spin: [60, 120, 180], base: [500, 800, 1100], dew: [18, 20, 21] },
  model: { storms: 0.72, from: iso(3), to: iso(6), wind: 27, motion: { speed: 13, to: 48 } },
  radar: { strong: 0, hail: 0 },
  balloon: { name: "Norman, OK", time: "2026-05-13T00:00:00.000Z", km: 32, measured: { cape: 1400, dew: 17, shear: 20 }, model: { cape: 3000, dew: 20, shear: 19 } },
  stations: { count: 24, time: iso(1), temp: 1.7, dew: -1.4 },
  ...over,
});
const outlook = (areas = [area()]): AutoOutlook => ({ v: 1, run: iso(0), made: iso(1.2), radar: iso(1.15), from: iso(2), to: iso(7), areas });
const read = (lang: "en" | "es", a = area(), units: keyof typeof UNIT_PRESETS = "imperial") =>
  outlookWords(a, outlook([a]), { t: translator(lang), fmt: { ...formatters(UNIT_PRESETS[units]), units: UNIT_PRESETS[units] }, zone: "America/Chicago", now: RUN + 1.3 * HOUR });
const all = (w: ReturnType<typeof read>) => [w.lead, w.place, ...w.measured, ...w.against, ...w.details, w.source];

/** A field as GRIB2 with one number a point (`template` 0) or a PNG (41). */
function message(nx: number, ny: number, packed: number[], template: 0 | 41, bitmap?: number[]): Uint8Array {
  const section = (n: number, size: number, fill: (v: DataView) => void) => {
    const v = new DataView(new ArrayBuffer(size));
    v.setUint32(0, size);
    v.setUint8(4, n);
    fill(v);
    return new Uint8Array(v.buffer);
  };
  let data = Uint8Array.from(packed);
  if (template === 41) {
    const chunk = (kind: string, body: Uint8Array) => {
      const b = new Uint8Array(body.length + 12);
      new DataView(b.buffer).setUint32(0, body.length);
      b.set([...kind].map((c) => c.charCodeAt(0)), 4);
      b.set(body, 8);
      return b;
    };
    const head = new DataView(new ArrayBuffer(13));
    head.setUint32(0, nx);
    head.setUint32(4, ny);
    head.setUint8(8, 8);
    // Every line with another filter: none, left, up, average, Paeth.
    const at = (x: number, y: number) => (x < 0 || y < 0 ? 0 : packed[y * nx + x]!);
    const paeth = (a: number, b: number, c: number) => {
      const p = a + b - c;
      const [da, db, dc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      return da <= db && da <= dc ? a : db <= dc ? b : c;
    };
    const lines = Array.from({ length: ny }, (_, y) => {
      const f = y % 5;
      return [f, ...Array.from({ length: nx }, (_, x) => (at(x, y) - [0, at(x - 1, y), at(x, y - 1), (at(x - 1, y) + at(x, y - 1)) >> 1, paeth(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1))][f]!) & 255)];
    });
    const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", new Uint8Array(head.buffer)), chunk("IDAT", deflateSync(Uint8Array.from(lines.flat()))), chunk("IEND", new Uint8Array())];
    data = Uint8Array.from(parts.flatMap((p) => [...p]));
  }
  const parts = [
    section(1, 21, () => {}),
    section(3, 72, (v) => (v.setUint32(30, nx), v.setUint32(34, ny))),
    section(4, 34, () => {}),
    // value = (10 + packed * 2^1) / 10^1
    section(5, 21, (v) => (v.setUint32(5, packed.length), v.setUint16(9, template), v.setFloat32(11, 10), v.setUint16(15, 1), v.setUint16(17, 1), v.setUint8(19, 8))),
    section(6, bitmap ? 6 + Math.ceil(bitmap.length / 8) : 6, (v) => {
      v.setUint8(5, bitmap ? 0 : 255);
      bitmap?.forEach((b, i) => b && v.setUint8(6 + (i >> 3), v.getUint8(6 + (i >> 3)) | (128 >> (i & 7))));
    }),
    section(7, 5 + data.length, (v) => data.forEach((b, i) => v.setUint8(5 + i, b))),
  ].flatMap((p) => [...p]);
  const head = new DataView(new ArrayBuffer(16));
  head.setUint32(0, 0x47524942);
  head.setUint8(7, 2);
  head.setUint32(12, 16 + parts.length + 4);
  return Uint8Array.from([...new Uint8Array(head.buffer), ...parts, 55, 55, 55, 55]);
}

describe("GRIB2", () => {
  it("reads a real HRRR field (hail at the ground, 6 May 2024) as ecCodes does", () => {
    const { nx, ny, values } = readGrib2(new Uint8Array(readFileSync("outlook/fixtures/hail.grib2")));
    expect([nx, ny]).toEqual([1799, 1059]);
    // Meters of hail: the five largest, how many aren't 0, and their sum.
    for (const [at, v] of [[824814, 0.1069], [826614, 0.097], [828414, 0.0897], [817614, 0.0884], [826613, 0.0868]] as const) expect(values[at]).toBeCloseTo(v, 5);
    expect(values.filter((v) => v > 0)).toHaveLength(6878);
    expect(values.reduce((a, b) => a + b)).toBeCloseTo(109.0691, 2);
  });

  it("reads plain numbers, a bitmap and PNG lines of every filter", () => {
    const packed = Array.from({ length: 60 }, (_, i) => (i * i * 7) % 251);
    const want = packed.map((p) => (10 + 2 * p) / 10);
    const near = (v: Float32Array, w: number[]) => w.forEach((x, i) => (Number.isNaN(x) ? expect(v[i]).toBeNaN() : expect(v[i]).toBeCloseTo(x, 4)));
    near(readGrib2(message(10, 6, packed, 0)).values, want);
    near(readGrib2(message(10, 6, packed, 41), inflateSync).values, want);
    near(readGrib2(message(4, 2, [1, 2, 3], 0, [1, 0, 0, 1, 0, 0, 1, 0])).values, [1.2, NaN, NaN, 1.4, NaN, NaN, 1.6, NaN]);
  });

  it("refuses what it doesn't know instead of guessing", () => {
    expect(() => readGrib2(new Uint8Array(40))).toThrow("Not GRIB2");
    const m = message(4, 2, [1, 2, 3, 4, 5, 6, 7, 8], 0);
    expect(() => readGrib2(m.subarray(0, 100))).toThrow("cut short");
    expect(() => readGrib2(message(10, 6, Array(60).fill(1), 41))).toThrow("packing 41");
  });
});

describe("the grid", () => {
  it("has the HRRR's corners where NOAA says", () => {
    expect(fromPoint(0, 0)[0]).toBeCloseTo(21.138, 3);
    expect(fromPoint(0, 0)[1]).toBeCloseTo(-122.7195, 3);
    // The upper right corner.
    expect(fromPoint(NX - 1, 1058)[0]).toBeCloseTo(47.8422, 2);
    expect(fromPoint(NX - 1, 1058)[1]).toBeCloseTo(-60.9168, 2);
    const [i, j] = toPoint(35.22, -97.44);
    const [lat, lon] = fromPoint(i, j);
    expect(lat).toBeCloseTo(35.22, 6);
    expect(lon).toBeCloseTo(-97.44, 6);
    const s = 90 * COLS + 150;
    expect(squareOf(...middleOf(s))).toBe(s);
    expect(squareOf(51, 10)).toBe(-1);
  });

  it("smooths without losing anything, and finds what's near", () => {
    const v = new Float32Array(COLS * ROWS);
    v[80 * COLS + 100] = 1;
    v[0] = 1;
    expect(gauss(v, 2).reduce((a, b) => a + b)).toBeCloseTo(2, 4);
    const t = top(v);
    expect(t[80 * COLS + 102]).toBe(1);
    expect(t[82 * COLS + 102]).toBe(0);
  });
});

describe("areas", () => {
  it("joins squares that touch at a corner and drops what's too small", () => {
    const marks = new Set([...square(5), 85 * COLS + 125, 86 * COLS + 126, ...Array.from({ length: 8 }, (_, i) => 87 * COLS + 127 + i), 20]);
    const g = groups((s) => marks.has(s));
    expect(g).toHaveLength(1);
    expect(g[0]).toHaveLength(35);
    expect(groups((s) => new Set(square(5)).has(s))).toEqual([]);
    expect(MIN_SQUARES).toBe(31);
  });

  it("draws one closed ring around every shape, with a hole or joined by a corner", () => {
    const hole = square(9).filter((s) => s !== 84 * COLS + 124);
    const corner = [...square(6), ...square(6).map((s) => s + 6 * COLS + 6)];
    for (const own of [square(9), hole, corner]) {
      const ring = outline(own);
      expect(ring[0]).toEqual(ring.at(-1));
      const inside = own.filter((s) => {
        const [lat, lon] = middleOf(s);
        return pointInRing(lon, lat, ring);
      });
      // Rounding may cut a corner square's middle off, no more.
      expect(inside.length).toBeGreaterThan(own.length * 0.93);
      const [lat, lon] = middleOf(80 * COLS + 116);
      expect(pointInRing(lon, lat, ring)).toBe(false);
    }
  });
});

describe("the words", () => {
  it("say what, where and when, with the numbers of the data", () => {
    const w = read("en");
    const text = (x: string) => x.replace(/\u202f|\u00a0/g, " ").replace(/ CDT/g, "");
    expect(text(w.lead)).toBe(
      "Storms with damaging wind and large hail are possible in northeastern Oklahoma and southern Kansas between 6:00 PM and 11:00 PM. In the test, about 9 in 10 areas like this one had at least one severe report.",
    );
    expect(text(w.place)).toBe("For one place in the area, the chance of a severe report within 25 mi is about 2 in 10, and about 6 in 10 where it's highest.");
    expect(text(w.measured[1]!)).toBe("The 7:00 PM balloon at Norman, OK, 20 mi outside the area, found drier air near the ground and less energy for storms than the model had for that hour.");
    expect(w.against[0]).toContain("warm air above");
    // The units of the trade are in the details only.
    expect([w.lead, w.place, ...w.measured, ...w.against].join(" ")).not.toMatch(/J\/kg|m²/);
    // The chances of single kinds failed the proof: no numbers for them.
    expect(w.details[0]).toMatch(/likeliest first: damaging wind, large hail, tornadoes\./);
    expect(w.details[0]).not.toMatch(/\d in 10/);
    expect(w.details.join(" ")).toContain("1,500 to 3,150 J/kg");
    expect(w.details.join(" ")).toContain("CAPE 1,400 and 3,000 J/kg");
    expect(w.details.join(" ")).toContain("3° warmer, dew points 3° lower (drier)");
  });

  it("say when the radar was read, and nothing about an empty one once that's half an hour ago", () => {
    const o = outlook();
    const at = (min: number, strong = 0) => outlookWords(area({ radar: { strong, hail: 0 }, balloon: null }), o, { t: translator("en"), fmt: { ...formatters(UNIT_PRESETS.imperial), units: UNIT_PRESETS.imperial }, zone: "America/Chicago", now: Date.parse(o.radar) + min * 60_000 }).measured;
    expect(at(29)[0]).toMatch(/^At 5:09 PM( CDT)? no strong storm was on radar in the area yet\.$/);
    expect(at(31)).toEqual([]);
    expect(at(120, 3)[0]).toMatch(/^At 5:09 PM( CDT)? strong storms were on radar in the area already\.$/);
  });

  it("never tell anyone to doubt a danger", () => {
    // Our way of working out CAPE gives an eighth less than the model's: that alone is no difference to name.
    expect(read("en", area({ balloon: { ...area().balloon!, measured: { cape: 2650, dew: 20, shear: 19 } } })).measured[1]).toContain("about what the model had");
    for (const s of all(read("en"))) expect(s).not.toMatch(/doubt|unlikely|don't worry/i);
  });

  it("are all there in Spanish, in metric units too", () => {
    const quiet = area({ chance: { any: 0.3, tornado: 0.02, hail: 0.08, wind: 0.2 }, air: { ...area().air, cape: [100, 300, 400], shear: [5, 8, 9] }, model: { ...area().model, storms: 0.3 }, balloon: { ...area().balloon!, km: 0, measured: { cape: 2900, dew: 20, shear: 26 } }, radar: { strong: 4, hail: 40 } });
    const words = (["n", "ne", "e", "se", "s", "sw", "w", "nw", "middle", "all"] as const).flatMap((part) => all(read("es", area({ states: [{ code: "NM", part }] }), "metric"))).concat(all(read("es", quiet, "metric")));
    for (const s of words) {
      expect(s).not.toMatch(/\{|\.\.|undefined|NaN/);
      expect(s).not.toMatch(/\b(the|storms|between|with|and|of|instead|had)\b/i);
    }
    for (const label of ["Automatic storm outlook", "Automatic, unofficial", "Automatic storm outlook (Experiment)", "What speaks against it", "Official for this area", "Details for weather fans", "no severe risk in this area"]) expect(ES[label]).toBeTruthy();
  });

  it("never sound like a warning and never call a place safe", () => {
    for (const s of all(read("en")).concat(all(read("en", area({ radar: { strong: 9, hail: 60 }, chance: { any: 0.99, tornado: 0.97, hail: 0.98, wind: 0.98 } }))))) {
      expect(s).not.toMatch(/\b(safe|take cover|shelter|warning|danger|imminent|will (hit|strike)|MCD|mesoscale discussion)\b/i);
      expect(s).not.toMatch(/[A-Z]{6,}/);
    }
  });

  it("name the likeliest kind when none stands out, and round chances honestly", () => {
    expect(mainKinds(area({ chance: { any: 0.3, tornado: 0.01, hail: 0.1, wind: 0.2 } }))).toEqual(["wind"]);
    const t = translator("en");
    expect([0.01, 0.07, 0.14, 0.94, 0.97, 1].map((p) => tenths(p, t))).toEqual(["less than 1 in 20", "less than 1 in 10", "about 1 in 10", "about 9 in 10", "more than 9 in 10", "more than 9 in 10"]);
  });
});

describe("showing it", () => {
  it("is off until someone switches it on", () => {
    expect(DEFAULT_RADAR.showAutoOutlook).toBe(false);
    expect(normalizeRadar({ ...DEFAULT_RADAR, showAutoOutlook: undefined as unknown as boolean }).showAutoOutlook).toBe(false);
  });

  it("disappears when its data is older than two model runs or its hours are over", () => {
    const o = outlook();
    expect(currentAreas(o, RUN + 1.3 * HOUR)).toHaveLength(1);
    expect(currentAreas(o, RUN + 3.4 * HOUR)).toHaveLength(1);
    expect(currentAreas(o, RUN + 3.6 * HOUR)).toEqual([]);
    expect(currentAreas(null, RUN)).toEqual([]);
  });

  it("takes a whole file or none", () => {
    expect(parseAutoOutlook(JSON.parse(JSON.stringify(outlook()))).areas).toHaveLength(1);
    expect(parseAutoOutlook(outlook([])).areas).toEqual([]);
    for (const bad of [null, {}, "x", { ...outlook(), v: 2 }, { ...outlook(), run: "soon" }, { ...outlook(), areas: [{ id: "a" }] }]) expect(() => parseAutoOutlook(bad)).toThrow();
  });

  it("puts official products about the same place first", () => {
    const [lat, lon] = middleOf(84 * COLS + 124);
    const box = (d: number, at = lon) => ({ type: "Polygon" as const, coordinates: [[[at - d, lat - d], [at + d, lat - d], [at + d, lat + d], [at - d, lat + d], [at - d, lat - d]]] });
    const a = (id: string, event: string, rank: number, geometry = box(0.2), source = "nws") => ({ id, event, rank, geometry, source }) as unknown as WeatherAlert;
    const list = [a("md", "Mesoscale Discussion", 28), a("w", "Tornado Warning", 90), a("far", "Tornado Warning", 90, box(0.2, lon + 15)), a("flood", "Flood Watch", 24), a("big", "Tornado Watch", 40, box(9)), a("w", "Tornado Warning", 90), a("own", "Tornado Warning", 90, box(0.2), "spotter")];
    expect(officialFor(area(), list).map((x) => x.id)).toEqual(["w", "big", "md"]);
  });

  it("says what the Storm Prediction Center's outlook has there, and for how much of it", () => {
    const [lat, lon] = middleOf(84 * COLS + 124);
    const feature = (rank: number, name: string, west: number) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [[[west, lat - 9], [lon + 9, lat - 9], [lon + 9, lat + 9], [west, lat + 9], [west, lat - 9]]] }, properties: { rank, name } }) as unknown as OutlookFeature;
    const all = spcRisk(area(), [feature(1, "General thunderstorms", lon - 9), feature(2, "Marginal risk", lon - 9), feature(3, "Slight risk", lon)]);
    expect(all).toMatchObject({ name: "Slight risk", level: 2, share: 1 });
    expect(spcRisk(area(), [feature(3, "Slight risk", lon)]).share).toBeCloseTo(0.5, 1);
    expect(spcRisk(area(), [feature(1, "General thunderstorms", lon - 9)])).toEqual({ name: null, level: 0, share: 0 });
  });
});
