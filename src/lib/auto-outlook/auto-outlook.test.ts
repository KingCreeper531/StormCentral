import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { OutlookFeature, WeatherAlert } from "../api/types";
import { MAX_AGE_MS, parseAutoOutlook, timeLeft } from "../feeds/auto-outlook";
import { outlookState, type AutoOutlookState } from "@/hooks/use-auto-outlook";
import { follow } from "@/hooks/use-followed-area";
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
import { inForce, officialFor, overlap, spcRisk } from "./compare";
import { successor } from "./successor";
import type { AutoArea, AutoOutlook } from "./types";
import { mainKinds, outlookWords, shareForSize, tenths } from "./words";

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
const all = (w: ReturnType<typeof read>) => [w.lead, w.size, w.place, ...w.measured, ...w.details, w.source];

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
    expect(text(w.lead)).toBe("Storms with damaging wind and large hail are possible in northeastern Oklahoma and southern Kansas between 6:00 PM and 11:00 PM. This doesn't rule out tornadoes. Storms may already be there before 6:00 PM.");
    expect(text(w.place)).toBe("For one place in the area, the chance of a severe report within 25 mi is about 2 in 10, and about 6 in 10 where it's highest. The edge isn't exact: storms can be severe outside it too.");
    // The units of the trade are in the details only.
    expect([w.lead, w.size, w.place, ...w.measured].join(" ")).not.toMatch(/J\/kg|m²/);
    // The chances of single kinds failed the proof: no numbers for them.
    expect(w.details[0]).toMatch(/likeliest first: damaging wind, large hail, tornadoes\./);
    expect(w.details[0]).not.toMatch(/\d in 10/);
    expect(w.details.join(" ")).toContain("1,500 to 3,150 J/kg");
    expect(w.details.join(" ")).toMatch(/Balloon at Norman, OK \(.*, 0 hours old, 20.mi outside the area\).*CAPE 1,400 and 3,000 J\/kg/);
    expect(w.details.join(" ")).toContain("3° warmer, dew points 3° lower (drier)");
  });

  it("say when the radar was read, and nothing about an empty one once that's half an hour ago", () => {
    const o = outlook();
    const at = (min: number, strong = 0) => outlookWords(area({ radar: { strong, hail: 0 }, balloon: null }), o, { t: translator("en"), fmt: { ...formatters(UNIT_PRESETS.imperial), units: UNIT_PRESETS.imperial }, zone: "America/Chicago", now: Date.parse(o.radar) + min * 60_000 }).measured;
    expect(at(29)[0]).toMatch(/^At 5:09 PM( CDT)? no strong storm was on radar in the area yet\.$/);
    expect(at(31)).toEqual([]);
    expect(at(120, 3)[0]).toMatch(/^At 5:09 PM( CDT)? strong storms were on radar in the area already\.$/);
  });

  it("tell of the balloon in the details only, with its age and distance", () => {
    const b = area().balloon!;
    for (const [km, hoursOld] of [[0, 1], [63, 7]] as const) {
      const w = read("en", area({ balloon: { ...b, km, time: new Date(RUN + (1.3 - hoursOld) * HOUR).toISOString() } }));
      expect([w.lead, w.size, w.place, ...w.measured].join(" ")).not.toMatch(/balloon|energy/i);
      expect(w.details.join(" ")).toMatch(km ? /7 hours old, 39.mi outside the area/ : /1 hour old, inside the area/);
      expect(w.details.join(" ")).toContain("found drier air near the ground and less energy for storms than the model had for that hour.");
    }
    // Our way of working out CAPE gives an eighth less than the model's: that alone is no difference to name.
    expect(read("en", area({ balloon: { ...b, measured: { cape: 2650, dew: 20, shear: 19 } } })).details.join(" ")).toContain("about what the model had");
  });

  it("say how areas of the same size did, and whether the test covered the hour", () => {
    expect([10_000, 20_000, 50_000, 100_000, 400_000].map(shareForSize)).toEqual([0.35, 0.66, 0.79, 0.85, 1]);
    expect(read("en", area({ km2: 12_000 })).size).toBe("In the test, about 4 in 10 areas of this size had at least one severe report.");
    expect(read("en").details.at(-1)).toContain("21:00 UTC, is one of those hours");
    const o = { ...outlook(), run: iso(1) };
    expect(outlookWords(area(), o, { t: translator("en"), fmt: { ...formatters(UNIT_PRESETS.imperial), units: UNIT_PRESETS.imperial }, zone: "UTC", now: RUN }).details.at(-1)).toContain("22:00 UTC, is between those hours and wasn't tested");
  });

  it("join Spanish days as people do, around midnight too", () => {
    const o = { ...outlook(), run: "2026-05-13T03:00:00Z", radar: "2026-05-13T04:10:00Z", from: "2026-05-13T05:00:00Z", to: "2026-05-13T10:00:00Z" };
    for (const now of ["2026-05-13T04:20:00Z", "2026-05-13T06:20:00Z"]) {
      const w = outlookWords(area({ radar: { strong: 3, hail: 0 } }), o, { t: translator("es"), fmt: { ...formatters(UNIT_PRESETS.imperial), units: UNIT_PRESETS.imperial }, zone: "America/Chicago", now: Date.parse(now) });
      for (const s of all(w)) expect(s).not.toMatch(/\b[dD]e el |\b[aA] el |\.\.|^Al /);
      expect(w.measured[0]).toMatch(now < "2026-05-13T05" ? /^A las 11:10/ : /^El martes a las 11:10/);
    }
  });

  it("name every kind of severe weather, the likely ones as possible and the rest as not ruled out", () => {
    const lead = (lang: "en" | "es", chance: AutoArea["chance"]) => read(lang, area({ chance })).lead;
    expect(lead("en", { any: 0.3, tornado: 0.1, hail: 0.02, wind: 0.25 })).toMatch(/^Storms with damaging wind are possible .* This doesn't rule out tornadoes and large hail\./);
    expect(lead("es", { any: 0.3, tornado: 0.1, hail: 0.02, wind: 0.25 })).toContain("Eso no descarta tornados y granizo grande.");
    expect(lead("en", { any: 0.99, tornado: 0.9, hail: 0.9, wind: 0.9 })).not.toContain("rule out");
    for (const tornado of [0, 0.29, 0.3, 1]) expect(lead("en", { any: 0.9, tornado, hail: 0.5, wind: 0.6 })).toContain("tornadoes");
  });

  it("have a name for Washington", () => {
    for (const lang of ["en", "es"] as const) expect(read(lang, area({ states: [{ code: "DC", part: "all" }] })).lead).toContain("Washington, D.C.");
  });

  it("never tell anyone to doubt a danger, and never make a chance small", () => {
    for (const s of all(read("en"))) expect(s).not.toMatch(/\bdoubt|unlikely|don't worry|\bonly\b|\blow\b|less likely/i);
  });

  it("are all there in Spanish, in metric units too", () => {
    const quiet = area({ chance: { any: 0.3, tornado: 0.02, hail: 0.08, wind: 0.2 }, air: { ...area().air, cape: [100, 300, 400], shear: [5, 8, 9] }, model: { ...area().model, storms: 0.3 }, balloon: { ...area().balloon!, km: 0, measured: { cape: 2900, dew: 20, shear: 26 } }, radar: { strong: 4, hail: 40 } });
    const words = (["n", "ne", "e", "se", "s", "sw", "w", "nw", "middle", "all"] as const).flatMap((part) => all(read("es", area({ states: [{ code: "NM", part }] }), "metric"))).concat(all(read("es", quiet, "metric")));
    for (const s of words) {
      expect(s).not.toMatch(/\{|\.\.|undefined|NaN/);
      expect(s).not.toMatch(/\b(the|storms|between|with|and|of|instead|had)\b/i);
    }
    for (const label of ["Automatic storm outlook", "Automatic, unofficial", "Automatic storm outlook (Experiment)", "When this was written", "Official for this area", "Details for weather fans", "Not available right now.", "No area drawn right now. Severe storms can still happen."]) expect(ES[label]).toBeTruthy();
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

  it("is over by the server's clock, not by the device's", () => {
    expect(timeLeft(outlook(), RUN + 1.3 * HOUR).leftMs).toBe(MAX_AGE_MS - 1.3 * HOUR);
    expect(() => timeLeft(outlook(), RUN + 3.6 * HOUR)).toThrow("out of date");
    // From the future: broken.
    expect(() => timeLeft(outlook(), RUN - HOUR)).toThrow("out of date");
    const answer = { ...outlook(), leftMs: 20 * 60_000 };
    expect(outlookState(true, answer, false, false)).toMatchObject({ status: "ready", areas: [{ id: "2026-05-12T21-1" }] });
    expect(outlookState(true, answer, true, false)).toEqual({ status: "unavailable", outlook: null, areas: [] });
  });

  it("tells apart having no area, not being available and still loading", () => {
    expect(outlookState(true, { ...outlook([]), leftMs: 1000 }, false, false).status).toBe("ready");
    expect(outlookState(true, undefined, false, true).status).toBe("unavailable");
    expect(outlookState(true, undefined, false, false).status).toBe("loading");
    expect(outlookState(false, { ...outlook(), leftMs: 1000 }, false, false).status).toBe("off");
  });

  it("takes whole areas only, and never throws anything but an error of its own", () => {
    const parse = (o: unknown) => parseAutoOutlook(JSON.stringify(o));
    const good = JSON.parse(JSON.stringify(area())) as Record<string, unknown>;
    expect(parse(outlook()).areas).toEqual([good]);
    expect(parse(outlook([])).areas).toEqual([]);
    for (const bad of [null, {}, "x", [], { ...outlook(), v: 2 }, { ...outlook(), run: "soon" }, { ...outlook(), areas: null }, { ...outlook(), areas: [null] }]) expect(() => parse(bad)).toThrow("can't be read");
    expect(() => parseAutoOutlook("<html>")).toThrow("can't be read");
    expect(() => parseAutoOutlook(" ".repeat(1_000_001))).toThrow("too large");
    // Every field, everywhere, swapped for things it can't be: that area goes, the good one stays.
    const wrong = [null, {}, [], "x", -99_999_999];
    let tried = 0;
    const swap = (at: Record<string, unknown>, root: Record<string, unknown>) => {
      for (const key of Object.keys(at)) {
        const was = at[key];
        for (const w of wrong) {
          if (w === null && (key === "balloon" || key === "stations" || ((key === "from" || key === "to") && at !== root))) continue;
          at[key] = w;
          if (typeof w === "string" && key === "id") continue;
          const areas = parse({ ...outlook(), areas: [root, area({ id: "good" })] }).areas;
          expect(areas.map((a) => a.id), `${key} = ${JSON.stringify(w)}`).toEqual(["good"]);
          tried++;
        }
        at[key] = was;
        if (was && typeof was === "object") swap(was as Record<string, unknown>, root);
      }
    };
    const small = { ...good, ring: (good.ring as unknown[]).slice(0, 5) };
    swap(small, small);
    expect(tried).toBeGreaterThan(200);
    for (const [k, v] of [["states", [{ code: "AK", part: "n" }]], ["states", [{ code: "constructor", part: "n" }]], ["states", [{ code: "OK", part: "constructor" }]], ["balloon", { ...area().balloon!, name: "Click here, OK" }], ["id", "<b>"]] as const) expect(() => parse({ ...outlook(), areas: [{ ...good, [k]: v }] }), k).toThrow();
    expect(parse({ ...outlook(), areas: Array(60).fill(good) }).areas).toHaveLength(40);
  });

  it("keeps an open text with its area through the hourly files, and what's official when it's gone", () => {
    const shift = (by: number, id: string, size = 9) => area({ id, ring: outline(square(size).map((x) => x + by)) });
    const ready = (...areas: AutoArea[]): AutoOutlookState => ({ status: "ready", outlook: outlook(areas), areas });
    const old = shift(0, "a-1");
    const first = follow("a-1", [], ready(old));
    expect(first).toEqual({ area: old, had: [old] });
    // The next answer with the same file changes nothing.
    expect(follow("a-1", first.had, ready(old)).had).toBe(first.had);
    // The same outline under a new name, beside a larger one farther off; then it moves on, a bit each hour.
    const same = shift(0, "b-2");
    const second = follow("a-1", first.had, ready(shift(30, "b-1", 14), same));
    expect(second).toEqual({ area: same, had: [same, old] });
    const moved = shift(4, "c-1");
    const third = follow("a-1", second.had, ready(moved));
    expect(third).toEqual({ area: moved, had: [moved, same, old] });
    // A corner in common isn't the same area.
    expect(successor(old, [shift(7 + 7 * COLS, "d-1")])).toBeNull();
    // Gone, or not to be had: the outlines stay, and an area that comes back is found again.
    const gone = follow("a-1", third.had, ready(shift(60, "e-1")));
    expect(gone).toEqual({ area: null, had: third.had });
    expect(follow("a-1", third.had, { status: "unavailable", outlook: null, areas: [] })).toEqual({ area: null, had: third.had });
    expect(follow("a-1", gone.had, ready(shift(5, "f-1"))).area?.id).toBe("f-1");
    expect(follow("a-1", [], ready())).toEqual({ area: null, had: [] });
  });

  it("settles faraway shapes by their boxes", () => {
    let asked = 0;
    const ring = Array.from({ length: 5000 }, (_, i): [number, number] => [-70 + Math.cos(i / 796) * 2, 44 + Math.sin(i / 796) * 2]);
    const far = new Proxy(ring, { get: (r, k) => (typeof k === "string" && /^\d+$/.test(k) && asked++, Reflect.get(r, k)) });
    const g = { type: "Polygon" as const, coordinates: [far] };
    for (let i = 0; i < 50; i++) expect(overlap(area(), g)).toBe(false);
    // Once, to find its box.
    expect(asked).toBeLessThan(2 * ring.length);
  });

  it("puts official products about the same place first", () => {
    const [lat, lon] = middleOf(84 * COLS + 124);
    const box = (d: number, at = lon) => ({ type: "Polygon" as const, coordinates: [[[at - d, lat - d], [at + d, lat - d], [at + d, lat + d], [at - d, lat + d], [at - d, lat - d]]] });
    const a = (id: string, event: string, rank: number, geometry = box(0.2), source = "nws") => ({ id, event, rank, geometry, source }) as unknown as WeatherAlert;
    const list = [a("md", "Mesoscale Discussion", 28), a("w", "Tornado Warning", 90), a("far", "Tornado Warning", 90, box(0.2, lon + 15)), a("flood", "Flood Watch", 24), a("big", "Tornado Watch", 40, box(9)), a("w", "Tornado Warning", 90), a("own", "Tornado Warning", 90, box(0.2), "spotter")];
    expect(officialFor([area()], list).map((x) => x.id)).toEqual(["w", "big", "md"]);
    expect(inForce(officialFor([area()], list))).toBe(true);
    expect(inForce(officialFor([area()], [a("md", "Mesoscale Discussion", 28)]))).toBe(false);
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
