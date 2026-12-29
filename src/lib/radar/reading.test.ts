import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { echoIntensity, motionField, uniformMotion } from "./nowcast";
import { MIN_ECHO_KM2, readPicture, type Reading } from "./reading";
import cuts from "./reading-cuts.json";
import { fallingIn, isIce, type NearestReport } from "../aviation/now";
import { Told } from "./reading-told";
import { fallsNow, radarToMiss, readingWords, tellsOfRain, withIce, iceAlone } from "./reading-words";
import { dbzOf } from "./recolor";
import { farFromRadar } from "./areas";
import { nearestSites } from "./site-utils";

const N = 200;
/** A picture with boxes of rain: middle x, middle y (km east and south of the place), width, height, dBZ. */
function picture(...boxes: [number, number, number, number, number][]) {
  const d = new Float32Array(N * N).fill(NaN);
  for (const [cx, cy, w, h, v] of boxes) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(N / 2 + cy - Math.floor(h / 2) + y) * N + N / 2 + cx - Math.floor(w / 2) + x] = v;
  return d;
}
/** Everything moves this many km a minute east and south. */
const moves = (u: number, v = 0) => uniformMotion({ cols: 4, rows: 4, block: 48, ox: 4, oy: 4 }, u, v);

/** From noon on. */
const clock = (minutes: number) => `12:${String(Math.round(minutes)).padStart(2, "0")} PM`;

describe("readPicture", () => {
  it("gives a time to rain that's near and wide enough", () => {
    const r = readPicture(picture([-20, 0, 20, 60, 45]), N, moves(1));
    expect(r).toMatchObject({ here: null, coming: { strength: 2 } });
    expect(r.coming!.minutes).toBeGreaterThanOrEqual(7);
    expect(r.coming!.minutes).toBeLessThanOrEqual(10);
    expect(r.coming!.deg).toBeCloseTo(270, -1);
  });

  it("doesn't count on a narrow shower far away", () => {
    const r = readPicture(picture([-45, 0, 6, 6, 45]), N, moves(1));
    expect(r.coming).toBeNull();
    expect(r.nearest).toMatchObject({ going: "here" });
  });

  it("tells away from past", () => {
    expect(readPicture(picture([40, 0, 20, 20, 30]), N, moves(1)).nearest!.going).toBe("away");
    expect(readPicture(picture([-40, 40, 20, 20, 30]), N, moves(1)).nearest!.going).toBe("past");
    expect(readPicture(picture([40, 0, 20, 20, 30]), N, moves(0.05)).nearest!.going).toBe("nowhere");
    expect(readPicture(picture([40, 0, 20, 20, 30]), N, null).nearest!.going).toBeNull();
  });

  it("says when rain over the place ends", () => {
    const r = readPicture(picture([0, 0, 20, 60, 52]), N, moves(1));
    expect(r.here).toBe(3);
    expect(r.ends).toBeGreaterThanOrEqual(11);
    expect(r.ends).toBeLessThanOrEqual(14);
    // A gap of a few minutes isn't the end of it.
    expect(readPicture(picture([0, 0, 20, 60, 30], [-19, 0, 10, 60, 30]), N, moves(1)).ends).toBeGreaterThan(20);
  });

  it("doesn't pass a storm's light front edge off as the storm", () => {
    const storm = picture([-14, 0, 6, 60, 25], [-27, 0, 20, 60, 55]);
    expect(readPicture(storm, N, moves(1))).toMatchObject({ coming: { strength: 1 }, heavier: true });
    expect(readPicture(picture([-14, 0, 6, 60, 25]), N, moves(1))).toMatchObject({ coming: { strength: 1 }, heavier: false, heavierIn: null, strongIn: null, strongMay: false });
  });

  it("knows when it gets heavier: minutes up to a quarter of an hour, and up to half an hour that heavy rain may come", () => {
    const light: [number, number, number, number, number] = [0, 0, 60, 60, 25];
    const read = (...more: Parameters<typeof picture>) => readPicture(picture(light, ...more), N, moves(1));
    expect(read()).toMatchObject({ here: 1, heavier: false, heavierIn: null, strongIn: null, strongMay: false });
    // Its edge is 10 km off, and has to cover a third of the 3 km around.
    expect(read([-20, 0, 20, 40, 40])).toMatchObject({ here: 1, heavier: true, strongIn: null, strongMay: false });
    expect(read([-20, 0, 20, 40, 40]).heavierIn).toBeGreaterThanOrEqual(7);
    expect(read([-20, 0, 20, 40, 40]).heavierIn).toBeLessThanOrEqual(11);
    expect(read([-34, 0, 20, 40, 40])).toMatchObject({ heavierIn: null });
    const strong = read([-20, 0, 20, 40, 55]);
    expect(strong).toMatchObject({ here: 1, strongMay: true });
    expect(strong.strongIn).toBeGreaterThanOrEqual(7);
    expect(strong.strongIn).toBeLessThanOrEqual(12);
    expect(read([-34, 0, 20, 40, 55])).toMatchObject({ strongIn: null, strongMay: true });
    expect(read([-50, 0, 20, 40, 55])).toMatchObject({ strongIn: null, strongMay: false });
    // Beside the track: near enough for "may" only.
    expect(read([-12, 7, 6, 6, 55])).toMatchObject({ strongIn: null, strongMay: true });
    expect(readPicture(picture(light, [-20, 0, 20, 40, 55]), N, null)).toMatchObject({ strongIn: null, strongMay: false });
  });

  it("is told of a hailstorm all the way, though its front edge is weaker than its middle", () => {
    const by = new Told();
    const told: string[] = [];
    // From 80 km off, a kilometer a minute, a scan every two minutes.
    for (let minute = 0; minute <= 110; minute += 2) {
      const x = minute - 80;
      const boxes: Parameters<typeof picture> = [[x, 0, 24, 24, 40], [x, 0, 14, 14, 55], [x, 0, 8, 8, 68]];
      const reading = readPicture(picture(...boxes.filter(([at, , w]) => at + w / 2 < N / 2)), N, moves(1));
      const said = readingWords(reading, { clock, ageMin: 0, temp: 25, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator("en") });
      if (by.wait(said, minute * 60_000) !== 0) continue;
      by.tell(said, minute * 60_000);
      told.push(`${minute}: ${said.text}`);
    }
    expect(told).toMatchInlineSnapshot(`
      [
        "0: Heavy rain, hail likely 46 mi west, moving your way. It may pass close by.",
        "8: Moderate rain 37 mi west, moving toward you. Heavier rain follows.",
        "38: Moderate rain 18 mi west, moving toward you. A strong storm may be here within half an hour (our estimate).",
        "54: Moderate rain 8 mi west, moving toward you, here in about 15 minutes (our estimate). A strong storm may be here within half an hour (our estimate).",
        "66: Moderate rain 1 mi west, about to get here (our estimate). A strong storm may be here about 12:06 PM (our estimate).",
        "70: Moderate rain here now. A strong storm may be here about 12:02 PM (our estimate).",
        "74: Heavy rain, hail likely here now.",
        "96: Heavy rain, hail likely 6 mi east, moving away.",
      ]
    `);
  });

  /** A storm of light rain with a heavy part, `minute` km further east each minute: from 0, when its front edge is over the place. */
  const passing = (minute: number, [front, back]: readonly [number, number], [heavy, last]: readonly [number, number]) => {
    const box = (from: number, to: number, h: number, v: number) => [Math.floor((2 * minute - from - to) / 2), 0, to - from, h, v] as [number, number, number, number, number];
    return readPicture(picture(box(front, back, 60, 27), box(heavy, last, 40, 58)), N, moves(1));
  };
  const words = (r: Reading, temp: number) => readingWords(r, { clock, ageMin: 0, temp, km: (k) => `${Math.max(1, Math.round(k / 1.609))} mi`, t: translator("en") });

  it("tells each stage of a storm that passes over in five scans once", () => {
    const film = (temp: number) => {
      const by = new Told();
      return [2, 14, 26, 38, 50].map((minute) => {
        const said = words(passing(minute, [0, 44], [14, 30]), temp);
        const wait = by.wait(said, minute * 60_000);
        // The page waits that long with it, if the next scan doesn't come first.
        const heard = wait !== null && wait < 12 * 60_000;
        if (heard) by.tell(said, minute * 60_000 + wait);
        return (heard ? "" : "(not read out) ") + said.text;
      });
    };
    expect(film(12)).toMatchInlineSnapshot(`
      [
        "Light rain here now. A strong storm may be here about 12:10 PM (our estimate).",
        "Heavy rain here now.",
        "(not read out) Heavy rain here now.",
        "Light rain here now, ending in about 8 minutes (our estimate). Heavy rain 6 mi east, moving away.",
        "Heavy rain 13 mi east, moving away.",
      ]
    `);
    expect(film(33)).toMatchInlineSnapshot(`
      [
        "Light rain is probably falling here. A strong storm may be here about 12:10 PM (our estimate).",
        "Heavy rain here now.",
        "(not read out) Heavy rain here now.",
        "Light rain is probably falling here. Heavy rain 6 mi east, moving away.",
        "Heavy rain 13 mi east, moving away.",
      ]
    `);
  });

  it("never lets a storm that moves away come nearer", () => {
    for (const temp of [12, 33]) for (const heavy of [[14, 30], [18, 36], [26, 40]] as const) {
      let last = 0;
      let seen = 0;
      for (let minute = heavy[0]; minute <= 80; minute++) {
        const { text } = words(passing(minute, [0, 44], heavy), temp);
        if (/^Heavy rain here now/.test(text)) expect(text).not.toContain(" mi ");
        const miles = Number(/(\d+) mi east, moving away/.exec(text)?.[1] ?? NaN);
        if (Number.isNaN(miles)) continue;
        expect(miles, `${temp} °C, minute ${minute}: ${text}`).toBeGreaterThanOrEqual(last);
        expect(text).toContain("Heavy rain");
        [last, seen] = [miles, seen + 1];
      }
      expect(seen).toBeGreaterThan(20);
    }
  });

  it("leaves out what's smaller than 12 square kilometers, and never calls faint echoes nothing", () => {
    expect(MIN_ECHO_KM2).toBe(12);
    expect(readPicture(picture([20, 0, 3, 3, 60]), N, null)).toMatchObject({ nearest: null, faint: false });
    expect(readPicture(picture([20, 0, 4, 3, 60]), N, null).nearest).not.toBeNull();
    expect(readPicture(picture([20, 0, 30, 30, 12]), N, null)).toMatchObject({ nearest: null, faint: true, over: null });
    expect(readPicture(picture([0, 0, 30, 30, 12]), N, null)).toMatchObject({ faint: true, over: 10 });
    // Faint over the place and stronger elsewhere, as in light snow; and a speck too small for rain in it.
    expect(readPicture(picture([0, 0, 30, 30, 17], [60, 0, 9, 9, 30]), N, null)).toMatchObject({ here: null, over: 15, nearest: { strength: 1 } });
    expect(readPicture(picture([0, 0, 30, 30, 7], [0, 0, 2, 2, 26]), N, null)).toMatchObject({ here: null, over: 15 });
    expect(readPicture(picture([0, 0, 30, 30, 25]), N, null)).toMatchObject({ here: 1, over: null });
  });
});

/** As the worker reads it: from the colors, not the values. */
function read(cut: (typeof cuts)["arrives"]): Reading {
  const raw = inflateSync(Buffer.from(cut.scans, "base64"));
  const { stops } = NOAA_REFLECTIVITY;
  const painted = [0, 1].map((k) => {
    const out = new Uint8ClampedArray(320 * 320 * 4);
    for (let i = 0; i < 320 * 320; i++) {
      const v = raw[k * 320 * 320 + i]!;
      if (v < 2) continue;
      const n = parseInt(stops[Math.max(0, Math.min(stops.length - 1, Math.round(v / 2 - 30 - stops[0]!.value)))]!.color.slice(1), 16);
      out.set([n >> 16, (n >> 8) & 255, n & 255, 255], i * 4);
    }
    return out;
  });
  const [older, newer] = painted.map((p) => echoIntensity(p, 320, 320));
  const m = motionField(older!, newer!, 320, 320, 2, { pixelKm: 1 });
  return readPicture(dbzOf(painted[1]!), 320, m && { ...m, u: m.u.map((x) => x / cut.gapMin), v: m.v.map((x) => x / cut.gapMin) });
}

describe("real pictures of NOAA", () => {
  it("Michigan, June 2022: the rain came after 8 minutes", () => {
    const r = read(cuts.arrives);
    expect(Math.abs(r.coming!.minutes - 7.83)).toBeLessThan(5);
  });
  it("Hawaii, September 2026: the rain came after 8 minutes", () => {
    const r = read(cuts.hawaii);
    expect(Math.abs(r.coming!.minutes - 7.95)).toBeLessThan(10);
  });
  it("leaves out lone specks, and no rain came", () => {
    expect(read(cuts.specks)).toMatchObject({ here: null, coming: null, nearest: null, faint: false });
  });
});

describe("readingWords", () => {
  const TEMP = { rain: 10, snow: -5, mix: 1 };
  const base: Reading = { here: null, broad: true, ends: null, coming: null, nearest: null, beside: null, faint: false, over: null, moving: true, heavier: false, heavierIn: null, strongIn: null, strongMay: false };
  const say = (r: Partial<Reading>, lang: "en" | "es" = "en", ageMin = 0, kind: "rain" | "snow" = "rain") => readingWords({ ...base, ...r }, { clock, ageMin, temp: TEMP[kind], km: (k) => `${Math.round(k / 1.609)} mi`, t: translator(lang) });

  it("counts from now, not from the scan", () => {
    const coming = { km: 19.3, deg: 270, strength: 3 as const, minutes: 14 };
    expect(say({ coming }).text).toBe("Heavy rain 12 mi west, moving toward you, here in about 15 minutes (our estimate).");
    expect(say({ coming }, "en", 6).text).toBe("Heavy rain 12 mi west, moving toward you, here in about 8 minutes (our estimate).");
    expect(say({ coming }, "en", 13).text).toBe("Heavy rain 12 mi west, about to get here (our estimate).");
    expect(say({ coming }, "es").text).toBe("Lluvia fuerte a 12 mi al oeste, viene hacia ti y llega en unos 15 minutos (estimación nuestra).");
  });

  it("gives no minutes beyond a quarter of an hour", () => {
    expect(say({ coming: { km: 32, deg: 270, strength: 3, minutes: 25 } }).text).toBe("Heavy rain 20 mi west, moving toward you.");
    expect(say({ here: 1, ends: 40 }).text).toBe("Light rain here now.");
    expect(say({ here: 1, ends: 10 }).text).toBe("Light rain here now, ending in about 10 minutes (our estimate).");
  });

  it("calls it a pause where the forecast has more in the hours after", () => {
    const more = (r: Partial<Reading>, lang: "en" | "es" = "en") => readingWords({ ...base, ...r }, { clock, ageMin: 0, temp: 10, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator(lang), more: true }).text;
    // Richmond, December 28, 2026: "about to end" here, "Rain now, over by 7 PM" on Daily.
    expect([more({ here: 1, ends: 1 }), more({ here: 1, ends: 10 }), more({ here: 1, ends: 40 })]).toEqual(["Light rain here now, a pause soon (our estimate).", "Light rain here now, a pause in about 10 minutes (our estimate).", "Light rain here now."]);
    expect([more({ here: 1, ends: 1 }, "es"), more({ here: 1, ends: 10 }, "es")]).toEqual(["Lluvia ligera aquí ahora, pronto una pausa (estimación nuestra).", "Lluvia ligera aquí ahora, una pausa en unos 10 minutos (estimación nuestra)."]);
    expect(say({ here: 1, ends: 1 }).text).toBe("Light rain here now, about to end (our estimate).");
  });

  it("says when stronger rain comes behind it", () => {
    expect(say({ here: 1, heavier: true }).text).toBe("Light rain here now. Heavier rain follows.");
    expect(say({ here: 1, heavier: true }, "es").text).toBe("Lluvia ligera aquí ahora. Después viene lluvia más fuerte.");
  });

  it("speaks of the radar only when there's nothing", () => {
    expect(say({}).text).toBe("Radar shows nothing within 60 mi.");
    expect(say({ faint: true }).text).toBe("Radar shows only faint echoes within 60 mi. They may not reach the ground.");
    expect(say({ nearest: { km: 48, deg: 0, strength: 1, going: "away" } }, "en", 0, "snow").text).toBe("Snow 30 mi north, moving away.");
  });

  it("says so when even the nearest radar is far away, whatever it shows", () => {
    const far = (r: Partial<Reading>, lang: "en" | "es" = "en", more: object = {}) => readingWords({ ...base, ...r }, { clock, ageMin: 0, temp: 10, km: () => "60 mi", far: true, t: translator(lang), ...more }).text;
    expect(far({})).toBe("Radar shows nothing within 60 mi, but the nearest radar is far away: rain and snow can be missing.");
    expect(far({}, "es")).toBe("El radar no muestra nada a menos de 60 mi, pero el radar más cercano está lejos: puede faltar lluvia o nieve.");
    expect(far({ faint: true })).toContain("faint echoes within 60 mi, but the nearest radar is far away");
    expect(far({ here: 1, heavier: true })).toBe("Light rain here now. Heavier rain follows. The nearest radar is far away, so there can be more.");
    expect(far({ here: 1 }, "es")).toBe("Lluvia ligera aquí ahora. El radar más cercano está lejos, así que puede haber más.");
    // A silent one says that rain is missing already.
    expect(far({}, "en", { silent: { icao: "PAKC", minutes: 42 } })).not.toContain("far away");
    const [norman, kodiak, winnipeg] = [{ lat: 35.22, lon: -97.44 }, { lat: 57.79, lon: -152.41 }, { lat: 49.9, lon: -97.14 }];
    expect([norman, kodiak, winnipeg].map(farFromRadar)).toEqual([false, true, false]);
  });

  interface More {
    code?: number;
    /** What the nearest airport reports, and one behind it. */
    reports?: string;
    behind?: string;
    minutes?: number;
    temp?: number | null;
    /** The airport's own air. */
    tempC?: number;
    far?: boolean;
    island?: "hawaii" | "guam";
    tempOld?: boolean;
    rainAlert?: boolean;
    silent?: { icao: string; minutes: number };
    town?: null;
    station?: string;
    lang?: "en" | "es";
  }
  const all = (over: Reading["over"], kind: "rain" | "snow" | "mix", more: More = {}, r: Partial<Reading> = {}) => {
    const { reports, behind, minutes = 5, town, station, tempC, lang = "en", ...how } = more;
    const airport = (falls: string | undefined, name: string, km: number): NearestReport | null =>
      falls === undefined ? null : { airport: { id: name, town: town === null ? null : name, ...(station != null && { station }), lat: 47, lon: -92, at: 0, falls, ...(tempC != null && { tempC }) }, km, deg: 2, minutes, falls: falls ? fallingIn(falls) : null };
    const [near, other] = [airport(reports, "Duluth", 19), airport(behind, "Cloquet", 34)];
    const airports = { falling: [], nearest: near, ice: [near, other].find((a) => isIce(a?.falls)) ?? null };
    return readingWords({ ...base, faint: !r.nearest, over, ...r }, { clock, ageMin: 0, temp: TEMP[kind], airports, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator(lang), ...how });
  };
  const at = (...a: Parameters<typeof all>) => all(...a).text;
  const nearest = { km: 64, deg: 45, strength: 1 as const, going: "nowhere" as const };

  it("says how sure it is that something falls from a faint echo, and never passes one over", () => {
    const [here, probably, maybe] = [/^Light \S+( or snow)? here now\.$/, /^Light \S+( or snow)? is probably falling here\.$/, /^Faint echoes here: maybe light \S+( or snow)?, maybe nothing at the ground\.$/];
    const sure = (over: 5 | 10 | 15, kind: "rain" | "snow" | "mix", more = {}) => [here, probably, maybe].findIndex((r) => r.test(at(over, kind, more)));
    const row = (kind: "rain" | "snow" | "mix", more = {}) => ([5, 10, 15] as const).map((over) => sure(over, kind, more));
    // 0: here, 1: probably, 2: maybe.
    expect([row("snow"), row("mix"), row("rain")]).toEqual([[1, 1, 0], [2, 2, 1], [2, 2, 2]]);
    expect([row("snow", { reports: "-SN" }), row("mix", { reports: "UP" }), row("rain", { reports: "-RA" })]).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 1]]);
    for (const code of [undefined, 71]) for (const kind of ["snow", "mix", "rain"] as const) expect(row(kind, { reports: "", code })).toEqual([2, 2, 2]);
    // Daily says that it falls: one step surer, and which of the two it is.
    expect([row("snow", { code: 71 }), row("rain", { code: 61 })]).toEqual([[0, 0, 0], [1, 1, 1]]);
    expect(at(5, "mix", { code: 71 })).toBe("Light snow here now.");
    expect(at(15, "mix", { code: 61 })).toBe("Light rain is probably falling here.");
    // Just above freezing a report says which of the two where it fits the place's own heat.
    // The forecast's snow over a mountain nearby isn't what falls at 10 °C.
    expect(at(15, "rain", { code: 73, temp: 10.5 })).toBe(at(15, "rain", { code: 63, temp: 10.5 }));
    expect(at(15, "rain", { code: 73, temp: 3 })).toMatch(/rain or snow/i);
    expect(at(15, "mix", { code: 71, reports: "-RA", temp: 1.5 })).toBe("Light rain is probably falling here.");
    expect([at(15, "mix", { reports: "-SN", temp: 1.5 }), at(15, "mix", { reports: "-RA", temp: 0.5 })]).toEqual([expect.stringMatching(/^Light rain or snow /), expect.stringMatching(/^Light rain or snow /)]);
    expect(at(15, "mix", { reports: "-SN", minutes: 53, temp: 0.5 })).toMatch(/^Light snow /);
    expect(at(15, "snow", { reports: "-SN", minutes: 53 })).toMatch(/^Light snow /);
    // What's near comes after that, and is more.
    expect(at(10, "snow", {}, { nearest })).toBe("Light snow is probably falling here. Heavier snow 40 mi northeast, hardly moving.");
    expect(at(10, "snow", { lang: "es" }, { nearest })).toBe("Probablemente está cayendo nieve ligera aquí. Nieve más fuerte a 40 mi al noreste, casi no se mueve.");
    expect(at(5, "rain", {}, { nearest })).toBe("Faint echoes here: maybe light rain, maybe nothing at the ground. More rain 40 mi northeast, hardly moving.");
    // Without an echo Daily alone says nothing about the radar.
    expect(at(null, "snow", { code: 71 }, { faint: false })).toBe("Radar shows nothing within 60 mi.");
    expect(at(null, "snow", {}, { nearest })).toBe("Snow 40 mi northeast, hardly moving.");
    // Far from a radar nothing was counted.
    expect(at(15, "snow", { far: true })).toContain("but the nearest radar is far away");
    expect(at(15, "snow", { far: true, code: 71 })).toBe("Faint echoes here: maybe light snow, maybe nothing at the ground. The nearest radar is far away, so there can be more.");
    expect(at(5, "snow", { far: true, reports: "-SN" })).toBe("Light snow is probably falling here. The nearest radar is far away, so there can be more.");
    // What Daily's codes mean here.
    expect([null, 3, 48, 51, 66, 71, 77, 80, 85, 95].map(fallsNow)).toEqual([null, null, null, "rain", "ice", "snow", "snow", "rain", "snow", "rain"]);
  });

  it("tells what the nearest airport reports where the radar shows nothing or less, and freezing rain always", () => {
    const dry = { faint: false };
    expect(at(null, "snow", { reports: "-SN" }, dry)).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports light snow.");
    expect(at(null, "snow", { reports: "-SN", town: null }, dry)).toBe("Radar shows nothing here, but the airport 12 mi north reports light snow.");
    expect(at(null, "snow", { reports: "-SN", lang: "es" }, dry)).toBe("El radar no muestra nada aquí, pero el aeropuerto de Duluth, a 12 mi al norte, reporta nieve débil.");
    expect(at(null, "snow", { reports: "-SN", town: null, lang: "es" }, dry)).toBe("El radar no muestra nada aquí, pero el aeropuerto que está a 12 mi al norte reporta nieve débil.");
    // Central Park is no airport.
    const park = { reports: "-SN", station: "Central Park, New York" };
    expect(at(null, "snow", park, dry)).toBe("Radar shows nothing here, but the weather station at Central Park, New York, 12 mi north, reports light snow.");
    expect(at(null, "snow", { ...park, lang: "es", minutes: 40 }, dry)).toBe("El radar no muestra nada aquí, pero la estación meteorológica de Central Park, New York, a 12 mi al norte, reportó nieve débil hace 40 minutos.");
    expect(at(15, "rain", { reports: "RA", station: "Central Park, New York" })).toContain("The weather station at Central Park, New York, 12 mi north, reports rain.");
    expect(at(null, "snow", { ...park, station: "" }, dry)).toBe("Radar shows nothing here, but the weather station 12 mi north reports light snow.");
    expect(at(null, "snow", { reports: "-SN" }, { nearest })).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports light snow. Heavier snow 40 mi northeast, hardly moving.");
    // Nothing near is heavier than heavy.
    expect(at(null, "snow", { reports: "+SN" }, { nearest })).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports heavy snow. Snow 40 mi northeast, hardly moving.");
    expect(at(null, "snow", { reports: "" }, dry)).toBe("Radar shows nothing within 60 mi.");
    // The sensor couldn't tell which.
    expect(at(null, "snow", { reports: "UP" }, dry)).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports precipitation.");
    expect(at(null, "snow", { reports: "FZUP", lang: "es" }, dry)).toBe("El radar no muestra nada aquí, pero el aeropuerto de Duluth, a 12 mi al norte, reporta precipitación helada.");
    // More than light where the radar says light, no more often.
    expect(at(10, "snow", { reports: "SN" }, { nearest })).toBe("Light snow here now. The airport at Duluth, 12 mi north, reports snow. Heavier snow 40 mi northeast, hardly moving.");
    expect(at(10, "snow", { reports: "-SN" })).toBe("Light snow here now.");
    expect(at(10, "snow", { reports: "SN" })).toBe("Light snow here now. The airport at Duluth, 12 mi north, reports snow.");
    expect(at(null, "snow", { reports: "SN" }, { here: 1 })).toBe("Snow here now.");
    expect(at(null, "snow", { reports: "+SN" }, { here: 1 })).toBe("Snow here now. The airport at Duluth, 12 mi north, reports heavy snow.");
    expect(at(null, "rain", { reports: "RA" }, { here: 1 })).toBe("Light rain here now. The airport at Duluth, 12 mi north, reports rain.");
    expect(at(null, "rain", { reports: "-RA" }, { here: 1 })).toBe("Light rain here now.");
    // Ice, whatever the radar shows, and before it.
    expect(at(null, "mix", { reports: "-FZRA" }, dry)).toMatch(/^Radar shows nothing here, but the airport at Duluth, 12 mi north, reports light freezing rain\.$/);
    expect(at(5, "mix", { reports: "-FZDZ" })).toBe("The airport at Duluth, 12 mi north, reports light freezing drizzle. It may be falling here too.");
    expect(at(null, "mix", { reports: "FZRA" }, { here: 3 })).toBe("The airport at Duluth, 12 mi north, reports freezing rain. Heavy rain or snow here now.");
    expect(at(null, "mix", { reports: "FZRA" }, { here: 2, heavier: true })).toBe("The airport at Duluth, 12 mi north, reports freezing rain. Radar shows precipitation here too. It gets heavier.");
    expect(at(5, "mix", { reports: "-FZDZ", lang: "es" })).toBe("El aeropuerto de Duluth, a 12 mi al norte, reporta llovizna helada débil. Puede que también caiga aquí.");
    // The nearest radar sends nothing: that first, then the airport.
    expect(at(null, "snow", { reports: "-SN", silent: { icao: "KDLH", minutes: 34 } }, dry)).toBe("The nearest radar, KDLH, hasn't sent a picture for 34 minutes. Rain near you could be missing here. The airport at Duluth, 12 mi north, reports light snow.");
  });

  it("tells of an airport's thunder, which no picture of rain has", () => {
    expect(at(null, "rain", { reports: "TS", temp: 28 }, { faint: false })).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports a thunderstorm.");
    expect(at(null, "rain", { reports: "-TSRA", temp: 28 }, { here: 1 })).toBe("Light rain here now. The airport at Duluth, 12 mi north, reports a thunderstorm with light rain.");
    expect(at(null, "mix", { reports: "TSFZRA" }, { faint: false })).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reports a thunderstorm with freezing rain.");
  });

  it("doesn't tell of snow where it's warm, nor of plain rain where it freezes", () => {
    // 38 km off, or up a mountain.
    expect(at(5, "rain", { reports: "-SN", temp: 8 })).toBe("Light rain is probably falling here.");
    expect(at(null, "rain", { reports: "-SN", temp: 8 }, { here: 3 })).toBe("Heavy rain here now.");
    // Cold enough for it there: then it's this place's, as on Daily.
    expect(at(null, "rain", { reports: "-SN", temp: 4, tempC: 0.6 }, { here: 1 })).toMatch(/^(?:Light s|S)now here now\./);
    expect(at(null, "rain", { reports: "-SN", temp: 4, tempC: 2 }, { here: 1 })).toMatch(/snow here now\.$/i);
    expect([2.5, 3.5].map((tempC) => at(null, "rain", { reports: "-SN", temp: 4, tempC }, { here: 1 }))).toEqual(["Rain or snow here now.", "Light rain here now."]);
    expect(at(null, "rain", { reports: "-SN", temp: 4, tempC: 0.6, minutes: 40 }, { here: 1 })).toBe("Snow here now.");
    // A strong storm on the picture, or thunder on Daily, isn't talked down to snow.
    const cold = { reports: "-SN", temp: 4, tempC: 0.6 };
    expect(at(null, "rain", cold, { here: 4 })).toMatch(/hail/);
    expect(at(null, "rain", cold, { here: 1, strongIn: 20 })).toMatch(/^Light rain here now\..*strong storm/);
    expect(at(null, "rain", cold, { here: 1, strongMay: true })).toMatch(/strong storm may/);
    expect(at(null, "rain", cold, { coming: { km: 20, deg: 270, strength: 4, minutes: 14 } })).toMatch(/hail/);
    for (const near of ["nearest", "beside"] as const) for (const going of ["here", "past", "away", "nowhere", null] as const) expect(at(null, "rain", cold, { ...(near === "beside" && { here: 1 }), [near]: { km: 11, deg: 270, strength: 4, going } }), `${near} ${going}`).toMatch(/hail/);
    // Snow with ice pellets isn't rain.
    expect(at(null, "rain", { ...cold, reports: "-SNPL" }, { here: 1 })).toMatch(/^Snow here now\./);
    expect(at(null, "rain", { ...cold, reports: "-SNRA" }, { here: 1 })).toMatch(/^Rain or snow here now\./);
    // Ice pellets alone keep the airport's own sentence.
    expect(at(null, "rain", { ...cold, reports: "PL" }, { here: 1 })).toMatch(/^Light rain here now\..*ice pellets\.$/);
    expect(at(null, "rain", { ...cold, code: 95 }, { here: 1 })).toMatch(/^Light rain here now/);
    // The airport's own words stay.
    expect(at(null, "rain", { reports: "-SN", temp: 8 }, { faint: false })).toContain("reports light snow.");
    // Where nobody knows the temperature, the airport's word is the best there is.
    expect(at(10, "rain", { reports: "-SN", temp: null })).toBe("Light snow here now.");
    // Small hail from a thunderstorm isn't snow.
    for (const temp of [28, null]) expect(at(null, "rain", { reports: "+TSRAGS", temp }, { here: 4 })).toBe("Heavy rain, hail likely here now.");
    expect(at(15, "snow", { reports: "-RA" })).toBe("Light rain or snow here now.");
    expect(at(null, "snow", { code: 63 }, { here: 2 })).toBe("Rain or snow here now.");
  });

  it("never makes freezing rain smaller", () => {
    const dry = { faint: false };
    // Daily alone has it.
    expect(at(10, "snow", { code: 66 })).toBe("The forecast has freezing rain here now. Radar shows faint echoes here.");
    expect(at(10, "snow", { code: 56, lang: "es" })).toBe("El pronóstico indica llovizna helada aquí ahora. El radar muestra ecos débiles aquí.");
    expect(at(null, "snow", { code: 66 }, { here: 2 })).toBe("The forecast has freezing rain here now. Radar shows precipitation here too.");
    expect(at(null, "snow", { code: 67, reports: "" }, dry)).toBe("The forecast has heavy freezing rain. The airport at Duluth, 12 mi north, reports nothing falling. Radar shows nothing within 60 mi.");
    // An airport nearby measures something else: both, once.
    expect(at(null, "mix", { code: 66, reports: "RA" }, { here: 2 })).toBe("The forecast has freezing rain. The airport at Duluth, 12 mi north, reports rain. Rain or snow here now.");
    expect(at(null, "snow", { code: 66, reports: "-SN", minutes: 40 }, dry)).toBe("The forecast has freezing rain. The airport at Duluth, 12 mi north, reported light snow 40 minutes ago. Radar shows nothing within 60 mi.");
    expect(at(10, "mix", { code: 66, reports: "+RA", lang: "es" })).toBe("El pronóstico indica lluvia helada. El aeropuerto de Duluth, a 12 mi al norte, reporta lluvia fuerte. Lluvia o nieve ligera aquí ahora.");
    expect(at(null, "snow", { code: 66, reports: "", minutes: 40, town: null, lang: "es" }, dry)).toMatch(/^El pronóstico indica lluvia helada\. El aeropuerto que está a 12 mi al norte reportó que no cae nada hace 40 minutos\./);
    // An airport behind the nearest: what falls here is told by the nearest.
    expect(at(10, "snow", { reports: "-SN", behind: "-FZRA" })).toBe("The airport at Cloquet, 21 mi north, reports light freezing rain. Light snow here now.");
    expect(at(null, "snow", { reports: "-SN", behind: "-FZRA" }, dry)).toBe("Radar shows nothing here, but the airport at Cloquet, 21 mi north, reports light freezing rain. The airport at Duluth, 12 mi north, reports light snow.");
    expect(at(null, "snow", { reports: "", behind: "-FZRA", code: 66 }, dry)).toBe("Radar shows nothing here, but the airport at Cloquet, 21 mi north, reports light freezing rain.");
    // Before the silent radar, and where there's no picture.
    const silent = { icao: "KDLH", minutes: 34 };
    expect(at(null, "snow", { reports: "FZRA", silent }, dry)).toBe("The airport at Duluth, 12 mi north, reports freezing rain. The nearest radar, KDLH, hasn't sent a picture for 34 minutes. Rain near you could be missing here.");
    const old = { text: "The picture is old.", meaning: "old", weather: "unknown" as const };
    expect(withIce(old, { temp: -1, code: 66, km: String, t: translator("en") })).toEqual({ text: "The forecast has freezing rain here now. The picture is old.", meaning: "forecast-ice-old", weather: "ice", danger: { minutes: Infinity, hail: false, ice: true } });
    expect(iceAlone({ temp: -1, code: 66, km: String, t: translator("en") })).toEqual({ text: "The forecast has freezing rain here now.", meaning: "forecast-ice", weather: "ice", danger: { minutes: Infinity, hail: false, ice: true } });
    expect(iceAlone({ temp: -1, code: 61, km: String, t: translator("en") })).toBeNull();
    // Where it's warm, only the airport's word.
    expect(at(5, "rain", { reports: "-FZRA", temp: 12 })).toBe("The airport at Duluth, 12 mi north, reports light freezing rain. Light rain is probably falling here.");
    // That the radar is far away is said once.
    expect(at(null, "snow", { code: 66, reports: "-RA", far: true }, dry).match(/far away/g)).toHaveLength(1);
    expect(withIce(old, { temp: -1, code: 61, km: String, t: translator("en") })).toBe(old);
  });

  it("puts a strong storm on its way before what an airport says", () => {
    const coming = { km: 6, deg: 270, strength: 4 as const, minutes: 5 };
    expect(all(null, "rain", { reports: "-RA" }, { coming })).toMatchObject({ text: "Heavy rain, hail likely 4 mi west, moving toward you, here in about 5 minutes (our estimate). The airport at Duluth, 12 mi north, reports light rain.", weather: "storm", danger: { minutes: 5, hail: true, ice: false } });
    expect(at(5, "rain", {}, { coming })).toMatch(/^Heavy rain, hail likely .*\. Faint echoes here: maybe light rain, maybe nothing at the ground\.$/);
    expect(at(null, "snow", { reports: "-FZRA" }, { coming: { ...coming, strength: 3 } })).toMatch(/^Heavy rain or snow 4 mi west.*\. The airport at Duluth, 12 mi north, reports light freezing rain\.$/);
    expect(at(null, "rain", { reports: "-RA" }, { nearest: { ...nearest, strength: 3, going: "here" } })).toMatch(/^Heavy rain 40 mi/);
    expect(at(null, "rain", { reports: "-RA" }, { nearest: { ...nearest, strength: 3, going: "away" } })).toMatch(/^Radar shows nothing here, but/);
  });

  it("says how soon the heavier part comes, and has one time with the arrival line", () => {
    const track = { title: "Rain and hail about 12:35\u00a0PM", minutes: 35, hail: true };
    const say = (r: Partial<Reading>, more: object = {}, kind: "rain" | "snow" = "rain") => readingWords({ ...base, ...r }, { clock, ageMin: 2, temp: TEMP[kind], km: (k) => `${Math.round(k / 1.609)} mi`, t: translator("en"), ...more });
    expect(say({ here: 1, heavier: true, heavierIn: 12 }).text).toBe("Light rain here now. Heavier rain in about 10 minutes (our estimate).");
    expect(say({ here: 1, heavier: true, heavierIn: 3 }).text).toBe("Light rain here now. Heavier rain follows.");
    expect(say({ here: 1, heavier: true, heavierIn: 12 }, {}, "snow").text).toBe("Snow here now. Heavier snow in about 10 minutes (our estimate).");
    expect(say({ here: 1, heavierIn: 5, strongIn: 12, strongMay: true })).toMatchObject({ text: "Light rain here now. A strong storm may be here about 12:10 PM (our estimate).", weather: "storm", danger: { minutes: 10, hail: false } });
    expect(say({ here: 1, strongMay: true })).toMatchObject({ text: "Light rain here now. A strong storm may be here within half an hour (our estimate).", weather: "storm", danger: { minutes: Infinity } });
    // Two storms: the near one keeps its own time, and the line's comes after it.
    expect(say({ here: 1, heavier: true, strongIn: 12, strongMay: true }, { track })).toMatchObject({ text: "Light rain here now. A strong storm may be here about 12:10 PM (our estimate). Rain and hail about 12:35\u00a0PM (our estimate).", danger: { minutes: 10, hail: true } });
    // The same storm by both: the line's words and time, not another of our own.
    expect(say({ here: 1, heavier: true, strongIn: 12, strongMay: true }, { track: { ...track, minutes: 19 } })).toMatchObject({ text: "Light rain here now. Rain and hail about 12:35\u00a0PM (our estimate).", danger: { minutes: 10, hail: true } });
    expect(say({ coming: { ...nearest, strength: 3, minutes: 12 } }, { track: { ...track, minutes: 14 } }).text).toBe("Heavy rain 40 mi northeast, moving toward you. Rain and hail about 12:35\u00a0PM (our estimate).");
    expect(say({}, { track }).text).toBe("Rain and hail about 12:35\u00a0PM (our estimate).");
    expect(say({ coming: { ...nearest, strength: 3, minutes: 12 } }, { track }).text).toBe("Heavy rain 40 mi northeast, moving toward you, here in about 10 minutes (our estimate). Rain and hail about 12:35\u00a0PM (our estimate).");
    // Heavy rain here doesn't end while another storm is on its way; the line's own may be this one.
    expect(say({ here: 3, ends: 7 }).text).toBe("Heavy rain here now, ending in about 5 minutes (our estimate).");
    expect(say({ here: 3, ends: 7 }, { track })).toMatchObject({ text: "Heavy rain here now. Rain and hail about 12:35\u00a0PM (our estimate).", danger: { minutes: 0, hail: false } });
    expect(say({ here: 1, strongMay: true }, { track: { ...track, minutes: 25, turns: "The radar sees it spinning." } }).text).toBe("Light rain here now. Rain and hail about 12:35\u00a0PM (our estimate). The radar sees it spinning.");
    expect(say({ here: 3, ends: 7 }, { track: { ...track, minutes: 6 } }).text).toBe("Heavy rain here now.");
    // "May" is about this storm where the line has it soon, and another where it's much later.
    expect(say({ here: 1, strongMay: true }, { track: { ...track, minutes: 25 } }).text).toBe("Light rain here now. Rain and hail about 12:35\u00a0PM (our estimate).");
    expect(say({ here: 1, strongMay: true }, { track: { ...track, minutes: 50 } }).text).toBe("Light rain here now. A strong storm may be here within half an hour (our estimate). Rain and hail about 12:35\u00a0PM (our estimate).");
    // A warned storm's time stands in the heading above: here no second one, no end and no "may", only what comes well before it.
    const warned = { title: null, minutes: 35, hail: false };
    expect(say({ here: 1, ends: 7, strongMay: true }, { track: warned })).toMatchObject({ text: "Light rain here now.", weather: "storm", danger: { minutes: 35 } });
    expect(say({ here: 1, strongIn: 12, strongMay: true }, { track: warned })).toMatchObject({ text: "Light rain here now. Heavy rain may be here before the storm, about 12:10 PM (our estimate).", danger: { minutes: 10 } });
    expect(say({ here: 1, strongIn: 12, strongMay: true }, { track: { ...warned, minutes: 18 } }).text).toBe("Light rain here now.");
    expect(say({ here: 1, strongIn: 28 }, { track: { ...warned, minutes: 5 } }).text).toBe("Light rain here now.");
    expect(say({ coming: { ...nearest, strength: 3, minutes: 12 } }, { track: warned }).text).toBe("Heavy rain 40 mi northeast, moving toward you. Heavy rain may be here before the storm, about 12:10 PM (our estimate).");
    expect(say({}, { track: warned }).text).toBe("A strong storm may be here about 12:35 PM (our estimate).");
    // Its time has run out and the storm is late: then it's told once it's here.
    const by = new Told();
    const heard = ([[12, 1], [4, 1], [0, 1], [0, 3]] as const).map(([minutes, here], i) => {
      const said = say({ here }, { track: { ...track, minutes } });
      const wait = by.wait(said, i * 360_000);
      if (wait === 0) by.tell(said, i * 360_000);
      return wait === 0 && said.text;
    });
    expect(heard).toEqual(["Light rain here now. Rain and hail about 12:35\u00a0PM (our estimate).", expect.any(String), false, "Heavy rain here now."]);
    // No "ending" beside it.
    expect(say({ here: 1, ends: 5, strongMay: true }).text).toBe("Light rain here now. A strong storm may be here within half an hour (our estimate).");
    // Snow is no storm.
    expect(say({ here: 1, strongIn: 12, strongMay: true }, {}, "snow")).toMatchObject({ text: "Snow here now.", weather: "snow" });
    // Before freezing rain nearby, and once.
    expect(at(null, "rain", { reports: "-FZRA" }, { here: 1, strongIn: 12, strongMay: true })).toBe("Light rain here now. A strong storm may be here about 12:12 PM (our estimate). The airport at Duluth, 12 mi north, reports light freezing rain.");
  });

  it("says how old a report is from half an hour on", () => {
    expect(at(null, "snow", { reports: "-SN", minutes: 29 }, { faint: false })).toContain("reports light snow.");
    expect(at(null, "snow", { reports: "-SN", minutes: 44 }, { faint: false })).toBe("Radar shows nothing here, but the airport at Duluth, 12 mi north, reported light snow 45 minutes ago.");
    expect(at(10, "snow", { reports: "FZRA", minutes: 71, lang: "es" })).toBe("El aeropuerto de Duluth, a 12 mi al norte, reportó lluvia helada hace 70 minutos. Puede que también caiga aquí.");
  });

  it("is less sure of rain in the heat, never of heavy rain", () => {
    const say = (temp: number | null, here: 1 | 2 | 3 | 4, broad: boolean, more: More = {}) => at(null, "rain", { temp, ...more }, { here, broad, ends: 9 });
    for (const temp of [null, 24.9]) expect(say(temp, 1, false, { reports: temp === null ? undefined : "RA" })).toContain("Light rain here now, ending in about 9 minutes (our estimate).");
    expect([say(25, 1, true), say(29.9, 2, false)]).toEqual([expect.stringMatching(/^Light rain here now/), expect.stringMatching(/^Moderate rain here now/)]);
    expect(say(25, 1, false)).toBe("Light rain is probably falling here.");
    expect([say(30, 1, true), say(30, 2, true)]).toEqual(["Light rain is probably falling here.", "Moderate rain is probably falling here."]);
    expect(say(30, 1, false)).toBe("Echoes here: maybe light rain, maybe nothing at the ground.");
    expect(say(38, 3, false)).toMatch(/^Heavy rain here now/);
    // The nearest airport's rain doesn't make it surer, but is told; Daily's neither.
    expect(say(30, 1, false, { reports: "-RA" })).toBe("Echoes here: maybe light rain, maybe nothing at the ground. The airport at Duluth, 12 mi north, reports light rain.");
    expect(say(30, 1, true, { reports: "-RA", code: 61 })).toBe("Light rain is probably falling here.");
    // The two take turns while the echo wobbles: one kind of weather, so it isn't read out each time.
    for (const broad of [true, false]) expect(all(null, "rain", { temp: 30 }, { here: 1, broad }).weather).toBe("rain");
    // Not on Guam.
    expect(readingWords({ ...base, here: 1, broad: false }, { clock, ageMin: 0, temp: 31, island: "guam", km: String, t: translator("en") }).text).toBe("Light rain here now.");
    // What's on its way is still told.
    expect(at(null, "rain", { temp: 32 }, { here: 1, broad: false, strongMay: true })).toBe("Echoes here: maybe light rain, maybe nothing at the ground. A strong storm may be here within half an hour (our estimate).");
  });

  it("names the storm beside somebody whose own echo may be nothing in the heat", () => {
    // Its light edge over the place, its core from 6 km east on, leaving: one step further off and it was named.
    const edge = (u: number, core = 62) => readPicture(picture([14, 0, 26, 20, 25], [14, 0, 16, 14, core]), N, moves(u));
    const say = (r: Reading, more: object = {}) => readingWords(r, { clock, ageMin: 0, temp: 35, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator("en"), ...more });
    expect(edge(0.24)).toMatchObject({ here: 1, broad: false, beside: { strength: 3, going: "away" } });
    expect(say(edge(0.24))).toMatchObject({ text: "Echoes here: maybe light rain, maybe nothing at the ground. Heavy rain 4 mi east, moving away.", weather: "rain" });
    expect(say(edge(0.24), { temp: 26 }).text).toBe("Light rain is probably falling here. Heavy rain 4 mi east, moving away.");
    // Hardly moving, it may still get here: said once.
    expect(say(edge(0.05)).text).toBe("Echoes here: maybe light rain, maybe nothing at the ground. A strong storm may be here within half an hour (our estimate).");
    // On its way here it comes with its time, once.
    expect(say(edge(-0.5)).text).toMatch(/^Echoes here: .* ground\. A strong storm may be here [^.]*\(our estimate\)\.$/);
    // Heavy enough only: 45 dBZ isn't, nor is a speck, nor one 20 km off; and nothing where heavy rain is here.
    expect(edge(0.24, 45).beside).toBeNull();
    for (const far of [[8, 0, 1, 3, 60], [22, 0, 10, 10, 60]] as const) expect(readPicture(picture([0, 0, 6, 6, 25], [...far]), N, moves(0.24)).beside).toBeNull();
    expect(readPicture(picture([0, 0, 10, 10, 55], [9, 0, 4, 4, 60]), N, null)).toMatchObject({ here: 3, beside: null });
    // Slowly on its way: that's danger, and first told as such.
    const beside = { km: 13, deg: 270, strength: 4 as const, going: "here" as const };
    expect(all(null, "rain", { temp: 32, reports: "" }, { here: 1, broad: false, beside })).toMatchObject({ text: "Echoes here: maybe light rain, maybe nothing at the ground. Heavy rain, hail likely 8 mi west, moving your way. It may pass close by.", weather: "storm", danger: { minutes: Infinity, hail: true } });
    // Told as falling, the storm is named as well, and that the light rain ends isn't worth a word then; when it leaves, it is.
    expect(all(null, "rain", { temp: 20, reports: "-RA" }, { here: 1, ends: 6, heavier: true, beside })).toMatchObject({ text: "Light rain here now. Heavy rain, hail likely 8 mi west, moving your way. It may pass close by.", danger: { minutes: Infinity, hail: true } });
    expect(all(null, "rain", { temp: 20, reports: "-RA" }, { here: 1, ends: 6, beside: { ...beside, deg: 90, going: "away" } })).toMatchObject({ text: "Light rain here now, ending in about 6 minutes (our estimate). Heavy rain, hail likely 8 mi east, moving away.", weather: "rain" });
    expect(at(null, "rain", { temp: 20, reports: "-RA" }, { here: 1, heavier: true, beside: { ...beside, strength: 3, going: "away" } })).toBe("Light rain here now. Heavier rain follows. Heavy rain 8 mi west, moving away.");
  });

  it("makes no rain smaller for a temperature of this morning, or while the weather service tells of storms", () => {
    const say = (more: More) => at(null, "rain", { temp: 35, ...more }, { here: 1, broad: false });
    expect([say({}), say({ tempOld: true, reports: "-RA" }), say({ rainAlert: true })]).toEqual(["Echoes here: maybe light rain, maybe nothing at the ground.", "Light rain here now.", "Light rain here now."]);
    // Rain or snow still goes by the older one.
    expect(at(null, "snow", { tempOld: true }, { here: 1 })).toBe("Snow here now.");
    for (const e of ["Severe Thunderstorm Warning", "Tornado Warning", "Special Weather Statement", "Flood Warning", "Flash Flood Warning", "Flood Advisory", "Coastal Flood Statement", "Tropical Storm Warning", "Special Marine Warning"]) expect(tellsOfRain(e), e).toBe(true);
    for (const e of ["Extreme Heat Warning", "Heat Advisory", "Red Flag Warning", "Severe Thunderstorm Watch", "Flood Watch", "Air Quality Alert", "High Wind Warning"]) expect(tellsOfRain(e), e).toBe(false);
  });

  it("knows whether it covers half of what's around the place", () => {
    expect([picture([0, 0, 30, 30, 25]), picture([3, 0, 6, 30, 25]), picture([-3, 0, 4, 30, 25])].map((p) => readPicture(p, N, null)).map(({ here, broad }) => [here, broad])).toEqual([[1, true], [1, true], [1, false]]);
  });

  it("is less sure of light rain beside a dry airport, and of its edge where no airport tells", () => {
    const say = (more: More, r: Partial<Reading> = {}) => at(null, "rain", { temp: 12, ...more }, { here: 1, broad: true, ...r }).split(". ")[0];
    const [here, probably] = ["Light rain here now.", "Light rain is probably falling here."];
    const edge = { broad: false };
    expect([say({ reports: "-RA" }), say({ reports: "-RA" }, edge), say({}), say({}, edge), say({ reports: "" }), say({ reports: "" }, edge)].map((s) => s!.replace(/\.$/, "") + ".")).toEqual([here, here, here, probably, probably, probably]);
    // Daily's word counts where no airport tells, and nowhere else.
    expect([say({ code: 61 }, edge), say({ code: 61, reports: "" })]).toEqual([here, probably]);
    // Up to 30 °C too: the heat never makes it surer.
    expect([say({ temp: 27, reports: "" }), say({ temp: 27 })]).toEqual([probably, here]);
    // More than light rain, snow, islands, far from a radar, without a temperature and under an alert it's as it was.
    expect(say({ reports: "" }, { here: 2 })).toBe("Moderate rain here now.");
    expect(at(null, "snow", { reports: "" }, { here: 1, broad: false })).toBe("Snow here now.");
    expect([say({ reports: "", island: "hawaii" }), say({ temp: null }, edge), say({ reports: "", rainAlert: true })]).toEqual([here, here, here]);
    expect(say({ reports: "", far: true })).toBe("Light rain here now");
    // The storm beside it is named here as well.
    expect(at(null, "rain", { temp: 12, reports: "" }, { here: 1, beside: { km: 13, deg: 90, strength: 3, going: "away" } })).toBe("Light rain is probably falling here. Heavy rain 8 mi east, moving away.");
  });

  it("makes nothing of faint echo in the heat", () => {
    expect(at(15, "rain", { temp: 24.9, reports: "-RA" })).toBe("Light rain is probably falling here.");
    expect(at(15, "rain", { temp: 25 })).toBe("Radar shows only faint echoes within 60 mi. They may not reach the ground.");
    expect(at(15, "rain", { temp: 30, reports: "-RA" })).toBe("The airport at Duluth, 12 mi north, reports light rain.");
    // But on the islands.
    expect(at(15, "rain", { temp: 30, island: "hawaii" })).toBe("Faint echoes here: maybe light rain, maybe nothing at the ground.");
    expect(at(15, "rain", { temp: 30, code: 61 })).toBe("Faint echoes here: maybe light rain, maybe nothing at the ground.");
  });

  it("tells a screen reader the kind of weather, not how sure it is", () => {
    const kind = (...a: Parameters<typeof all>) => all(...a).weather;
    expect([kind(10, "snow"), kind(10, "snow", { reports: "-SN" }), kind(null, "snow", { reports: "-SN" }), kind(null, "snow", {}, { here: 1 })]).toEqual(["snow", "snow", "snow", "snow"]);
    expect([kind(5, "rain"), kind(null, "rain"), kind(null, "rain", {}, { nearest })]).toEqual(["dry", "dry", "dry"]);
    expect([kind(null, "rain", {}, { coming: { ...nearest, minutes: 12 } }), kind(null, "rain", {}, { here: 3 }), kind(null, "snow", { code: 66 }), kind(null, "rain", { silent: { icao: "KDLH", minutes: 34 } })]).toEqual(["soon", "storm", "ice", "unknown"]);
    // How bad it is.
    const strong = { ...nearest, strength: 3 as const };
    const danger = (...a: Parameters<typeof all>) => all(...a).danger;
    expect([danger(null, "rain", {}, { nearest: { ...strong, going: "here" } }), danger(null, "rain", {}, { coming: { ...strong, strength: 4, minutes: 30 } }), danger(null, "snow", { reports: "-FZRA" }, { here: 3 })]).toEqual([{ minutes: Infinity, hail: false, ice: false }, { minutes: 30, hail: true, ice: false }, { minutes: 0, hail: false, ice: true }]);
    expect([danger(5, "snow", { reports: "-FZRA" }), danger(null, "snow", { reports: "-FZRA" }), danger(null, "snow")]).toEqual([{ minutes: 0, hail: false, ice: true }, { minutes: Infinity, hail: false, ice: true }, undefined]);
  });

  it("is all Spanish with every report", () => {
    for (const code of [undefined, 67]) for (const minutes of [5, 50]) for (const behind of [undefined, "-FZDZ"]) for (const reports of [undefined, "", "-SN", "SN", "+SN", "-RA", "+TSRA", "-FZRA", "PL", "UP", "FZUP", "-RASN"])
      for (const town of [undefined, null] as const)
        for (const over of [null, 5, 10, 15] as const)
          for (const r of [{}, { nearest }, { here: 1 as const }, { coming: { ...nearest, minutes: 10 } }, { here: 1 as const, strongIn: 9 }, { here: 1 as const, strongMay: true }, { here: 1 as const, heavierIn: 9 }])
            for (const far of [false, true])
              for (const silent of r && Object.keys(r).length === 0 && !over ? [undefined, { icao: "KDLH", minutes: 34 }] : [undefined])
                expect(at(over, "snow", { reports, behind, code, minutes, town, far, silent, lang: "es" }, r)).not.toMatch(/\b(rain|snow|falling|here|heav\w*|more|airport|reports|light|freezing|north|the|shows)\b|\{/i);
  });

  it("says when the nearest radar is silent, instead of nothing", () => {
    const quiet = (r: Partial<Reading>, minutes: number | null) => readingWords({ ...base, ...r }, { clock, ageMin: 0, temp: 10, km: String, silent: { icao: "KTLX", minutes }, t: translator("en") }).text;
    expect(quiet({}, 41.6)).toBe("The nearest radar, KTLX, hasn't sent a picture for 42 minutes. Rain near you could be missing here.");
    expect(quiet({ faint: true }, null)).toBe("The nearest radar, KTLX, hasn't sent a picture for over an hour. Rain near you could be missing here.");
    // What the others see is still told.
    expect(quiet({ here: 1 }, 42)).toBe("Light rain here now.");
  });

  it("means the same while only the minutes and miles change", () => {
    const at = (km: number, minutes: number) => say({ coming: { km, deg: 270, strength: 3, minutes } }).meaning;
    expect(at(20, 14)).toBe(at(12, 9));
    expect(at(40, 30)).not.toBe(at(20, 14));
    expect(say({ here: 1 }).meaning).not.toBe(say({ here: 3 }).meaning);
  });

  it("has every sentence in Spanish", () => {
    const e = { km: 20, deg: 45, strength: 2 as const };
    const all: Partial<Reading>[] = [{ here: 4 }, { here: 2, ends: 1 }, { here: 2, ends: 9 }, { coming: { ...e, minutes: 1 } }, { coming: { ...e, minutes: 9 } }, { coming: { ...e, minutes: 50 } }, ...(["here", "away", "past", "nowhere", null] as const).map((going) => ({ nearest: { ...e, going } })), { faint: true }, {}];
    for (const r of all) for (const kind of ["rain", "snow"] as const) expect(say(r, "es", 0, kind).text).not.toMatch(/rain|snow|here|moving|radar shows|northeast/i);
  });
});

it("only a radar that is near can be missed: none of the US's in Canada's prairie", () => {
  expect(radarToMiss({ lat: 35.22, lon: -97.44 })).toBe("KTLX");
  expect(radarToMiss({ lat: 51.05, lon: -114.07 })).toBeNull();
  expect(radarToMiss({ lat: 46.81, lon: -71.21 })).toBeNull();
  expect(radarToMiss({ lat: 49.9, lon: -97.14 })).toBeNull();
  // Kodiak has no other radar than one some 250 km off.
  const kodiak = { lat: 57.79, lon: -152.41 };
  expect(radarToMiss(kodiak)).toBe(nearestSites(kodiak, 1)[0]!.icao);
});
