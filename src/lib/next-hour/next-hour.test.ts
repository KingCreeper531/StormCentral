import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { nextHourState } from "@/hooks/use-next-hour";
import { geometryContains } from "@/lib/geo";
import { translator } from "@/lib/i18n";
import { ES } from "@/lib/i18n/es";
import { loadWords } from "@/lib/i18n/words";
import { DEFAULT_RADAR } from "@/store/app-store";
import { inItsHour, isFresh, MAX_AGE_MS } from "./fresh";
import { around, edgesFor, keyFor, reaches, tooWideForStorms, type EdgeKind, type Edges, type WordRoom } from "./edges";
import { GRID, readCells, readNextHourList, stepOf, STEPS, toldAt, type NextHourKind, type Told } from "./next-hour";
import { HOW_OFTEN, maySnow, NEXT_HOUR_LIMITS, toldWords } from "./words";

const NOW = Date.UTC(2026, 11, 24, 16, 30);
const MIN = 60_000;
/** Everything unknown but for one cell. */
function map(lat: number, lon: number, value: number) {
  const cells = new Uint8Array(GRID.cols * GRID.rows).fill(255);
  cells[Math.floor((GRID.north - lat) / GRID.cell) * GRID.cols + Math.floor((lon - GRID.west) / GRID.cell)] = value;
  return cells;
}
const NORMAN = [35.221, -97.439] as const;

beforeAll(() => loadWords("es"));

describe("what it says of a place", () => {
  it("rain is in the low half and storms in the high half", () => {
    const cells = map(...NORMAN, 7 | (3 << 4));
    expect(toldAt(cells, "rain", ...NORMAN)).toEqual({ state: "chance", tenths: 7 });
    expect(toldAt(cells, "storms", ...NORMAN)).toEqual({ state: "chance", tenths: 3 });
    // The next cell north is another one.
    expect(toldAt(cells, "rain", NORMAN[0] + 0.02, NORMAN[1])).toEqual({ state: "unknown" });
  });
  it("where nobody looks it isn't dry, and there already isn't a chance", () => {
    expect(toldAt(map(...NORMAN, 11), "rain", ...NORMAN)).toEqual({ state: "there" });
    expect(toldAt(map(...NORMAN, 0), "rain", 40, -100)).toEqual({ state: "unknown" });
    for (const [lat, lon] of [[61.2, -149.9], [21.3, -157.9], [18.4, -66], [55.01, -100]] as const) expect(toldAt(map(...NORMAN, 0), "rain", lat, lon)).toEqual({ state: "outside" });
  });
  it("says it in both languages, and never like a warning", () => {
    const told: Told[] = [{ state: "outside" }, { state: "unknown" }, { state: "there" }, ...Array.from({ length: 11 }, (_, tenths): Told => ({ state: "chance", tenths }))];
    const say = (x: Told, lang: "en" | "es", kind: NextHourKind = "rain", cold = false) => toldWords(x, { kind, cold, place: "Norman", until: lang === "en" ? "5:02 PM" : "las 5:02 p. m.", scan: "4:02 PM", t: translator(lang) });
    for (const kind of ["rain", "storms"] as NextHourKind[])
      for (const cold of [false, true])
        for (const x of told) {
          const [en, es] = [say(x, "en", kind, cold), say(x, "es", kind, cold)];
          expect(en).toContain("Norman");
          expect(es).toContain("Norman");
          expect(es).not.toBe(en);
          // No warning, and no all-clear either: storms also come where the chance is small.
          expect(`${en} ${es}`).not.toMatch(/warning|danger|shelter|take cover|aviso|peligro|unlikely|no storm|dry|poco probable|\{/i);
        }
    const chance = (tenths: number): Told => ({ state: "chance", tenths });
    expect(say(chance(6), "en")).toBe("Norman: rain likely by 5:02 PM, about 6 in 10.");
    expect(say(chance(2), "en", "storms")).toBe("Norman: a heavy shower or storm by 5:02 PM, about 2 in 10.");
    expect(say(chance(0), "en", "storms")).toBe("Norman: a heavy shower or storm by 5:02 PM, less than 1 in 10.");
    expect(say(chance(4), "en", "rain", true)).toBe("Norman: maybe rain or snow, more than drizzle or flurries, by 5:02 PM, about 4 in 10.");
    expect(toldWords(chance(5), { kind: "rain", cold: false, place: "Meriden", until: "el vie a las 12:06 a. m.", scan: "", t: translator("es") })).toBe("Meriden: lluvia probable antes del vie a las 12:06 a. m., unas 5 de cada 10.");
    expect(toldWords({ state: "there" }, { kind: "rain", cold: false, place: "Meriden", until: "", scan: "las 11:15 p.m.", t: translator("es") })).toBe("Meriden: lluvia ya a las 11:15 p.m.");
    // Faint echo may be over the place now: that isn't what the small chance is about.
    expect([say(chance(0), "en"), say(chance(0), "es")]).toEqual(["Norman: rain, more than drizzle, by 5:02 PM, less than 1 in 10.", "Norman: lluvia, más que llovizna, antes de las 5:02 p. m., menos de 1 de cada 10."]);
  });
  it("it may be snow by the temperature, and in the cold half of the year until that's known", () => {
    const [january, july] = [Date.UTC(2026, 0, 15), Date.UTC(2026, 6, 15)];
    expect([maySnow(undefined, january), maySnow(undefined, july), maySnow(12, january), maySnow(1, july), maySnow(-5, january)]).toEqual([true, false, false, true, true]);
  });
  it("what it can't do and how often it's right have their Spanish", () => {
    for (const line of [NEXT_HOUR_LIMITS, ...HOW_OFTEN.rain, ...HOW_OFTEN.storms, ...STEPS.map((s) => s.word)]) expect(ES[line], line).toBeTruthy();
  });
});

describe("on the map", () => {
  const view = { west: -101, east: -94, south: 32, north: 38 };
  const box = around(view);
  /** A value for everything within `half` degrees of a place, on what's there already. */
  const square = (half: number, value: number, cells = new Uint8Array(GRID.cols * GRID.rows), [lat, lon]: readonly [number, number] = NORMAN) => {
    for (let y = 0; y < GRID.rows; y++) for (let x = 0; x < GRID.cols; x++) if (Math.abs(GRID.north - (y + 0.5) * GRID.cell - lat) < half && Math.abs(GRID.west + (x + 0.5) * GRID.cell - lon) < half) cells[y * GRID.cols + x] = value;
    return cells;
  };
  const lines = (e: Edges, kind: EdgeKind) => e.features.flatMap((f) => (f.properties.kind === kind && f.geometry.type === "MultiLineString" ? f.geometry.coordinates : []));
  const words = (e: Edges) => e.features.flatMap((f) => (f.geometry.type === "Point" ? [{ kind: f.properties.kind, lon: f.geometry.coordinates[0]!, lat: f.geometry.coordinates[1]! }] : []));
  it("says likely from 5 in 10 and very likely from 8", () => {
    expect([0, 2, 3, 4, 5, 7, 8, 10].map((n) => stepOf(n)?.word ?? null)).toEqual([null, null, "Maybe", "Maybe", "Likely", "Likely", "Very likely", "Very likely"]);
  });
  it("a line goes around what it says, with that on its right", () => {
    const [ring, ...more] = lines(edgesFor(square(1, 6), "rain", box), "likely");
    expect(more).toEqual([]);
    const lats = ring!.map((p) => p[1]!);
    const lons = ring!.map((p) => p[0]!);
    for (const [is, wanted] of [[Math.max(...lats), NORMAN[0] + 1], [Math.min(...lats), NORMAN[0] - 1], [Math.max(...lons), NORMAN[1] + 1], [Math.min(...lons), NORMAN[1] - 1]] as const) expect(Math.abs(is - wanted)).toBeLessThan(0.2);
    // Clockwise with north up.
    expect(ring!.reduce((sum, [x, y], i) => (i ? sum + (x! - ring![i - 1]![0]!) * (y! + ring![i - 1]![1]!) : 0), 0)).toBeGreaterThan(0);
  });
  it("where two lines would run together only the thick one is drawn, and apart both are", () => {
    const together = edgesFor(square(1, 9), "rain", box);
    expect([lines(together, "very").length, lines(together, "likely").length]).toEqual([1, 0]);
    const apart = edgesFor(square(0.7, 9, square(1.6, 6)), "rain", box);
    expect([lines(apart, "very").length, lines(apart, "likely").length]).toEqual([1, 1]);
  });
  it("small islands and holes are left out, and rain that was there already is no hole", () => {
    expect(lines(edgesFor(square(0.3, 9), "rain", box), "very")).toEqual([]);
    expect(lines(edgesFor(square(0.15, 0, square(1.5, 9)), "rain", box), "very")).toHaveLength(1);
    expect(lines(edgesFor(square(0.9, 0, square(1.8, 9)), "rain", box), "very")).toHaveLength(2);
    expect(lines(edgesFor(square(0.9, 11, square(1.8, 9)), "rain", box), "very")).toHaveLength(1);
  });
  it("no likely storm is left out, however small: it has a circle", () => {
    const phone = { west: -99, east: -96, south: 33.5, north: 37 };
    const lone = (e: Edges) => words(e).filter((x) => x.kind === "lone");
    for (const value of [6, 9]) {
      const e = edgesFor(square(0.03, value << 4), "storms", around(phone));
      expect(lone(e)).toHaveLength(1);
      expect([lone(e)[0]!.lat, lone(e)[0]!.lon].map((x) => Math.round(x * 10) / 10)).toEqual([35.2, -97.4]);
      expect([lines(e, "likely"), lines(e, "very")]).toEqual([[], []]);
      // As rain it's too small to draw.
      expect(edgesFor(square(0.03, value), "rain", around(phone)).features.filter((f) => f.properties.kind === "lone")).toEqual([]);
    }
    // A larger one has its line, and no circle.
    const large = edgesFor(square(0.3, 9 << 4), "storms", around(phone));
    expect([lone(large).length, lines(large, "very").length]).toEqual([0, 1]);
  });
  it("on a map of several states storms aren't drawn, and it says so", () => {
    const wide = { west: -106, east: -88, south: 28, north: 42 };
    expect([tooWideForStorms(wide), tooWideForStorms(view)]).toEqual([true, false]);
    expect(lines(edgesFor(square(1, 9 << 4), "storms", around(wide)), "very")).toEqual([]);
  });
  it("words stand inside what they say, and not on a mark", () => {
    expect(words(edgesFor(square(1, 9), "rain", box))).toMatchObject([{ kind: "very" }]);
    const mark = { lat: NORMAN[0], lon: NORMAN[1] };
    const [word] = words(edgesFor(square(1.8, 9), "rain", box, 400, [mark], { sizes: { very: [100, 100] }, covered: [], warnings: [], outlines: [] }));
    expect(Math.hypot(word!.lat - mark.lat, word!.lon - mark.lon)).toBeGreaterThan(0.45);
    expect(Math.max(Math.abs(word!.lat - mark.lat), Math.abs(word!.lon - mark.lon))).toBeLessThan(1.8);
  });
  it("a word that doesn't fit whole goes elsewhere or away", () => {
    const size = [100, 40] as const;
    const say = (more: Partial<WordRoom>, cells = square(1.8, 9)) => words(edgesFor(cells, "rain", box, 400, [], { sizes: { very: size }, covered: [], warnings: [], outlines: [], ...more }));
    const all = say({});
    expect(all.length).toBeGreaterThan(0);
    const [wide, high] = [((view.east - view.west) * 50) / 400, ((view.east - view.west) * 20 * Math.cos((NORMAN[0] * Math.PI) / 180)) / 400];
    // Whole in the view.
    for (const { lat, lon } of all) expect([lon - wide > view.west - 0.05, lon + wide < view.east + 0.05, lat - high > view.south - 0.05, lat + high < view.north + 0.05]).toEqual([true, true, true, true]);
    // Not on a warning's outline, and not on other lines while there's room elsewhere.
    const line = [[NORMAN[1], 20], [NORMAN[1], 50]];
    for (const more of [{ warnings: [line] }, { outlines: [line] }]) {
      const beside = say(more);
      expect(beside.length).toBeGreaterThan(0);
      expect(beside.every((w) => Math.abs(w.lon - NORMAN[1]) > wide - 0.05)).toBe(true);
    }
    expect(say({ covered: [view] })).toEqual([]);
    const lattice = Array.from({ length: 80 }, (_, i) => [[view.west + i * 0.1, 20], [view.west + i * 0.1, 50]]);
    expect([say({ warnings: lattice }).length, say({ outlines: lattice }).length > 0]).toEqual([0, true]);
  });
  it("its lines are faint inside an official warning and beside its outline", () => {
    const [lat, lon] = NORMAN;
    const ring = [[lon, lat - 3], [lon + 3, lat - 3], [lon + 3, lat + 3], [lon, lat + 3], [lon, lat - 3]];
    const e = edgesFor(square(1, 9), "rain", box, 400, [], { sizes: {}, covered: [], warnings: [ring], outlines: [] });
    const xs = (soft: boolean) => e.features.flatMap((f) => (f.properties.kind === "very" && !!f.properties.soft === soft && f.geometry.type === "MultiLineString" ? f.geometry.coordinates.flat() : [])).map((p) => p[0]!);
    expect([Math.min(...xs(true)) > lon - 0.4, Math.max(...xs(true)) > lon + 0.5]).toEqual([true, true]);
    expect([Math.max(...xs(false)) < lon, Math.min(...xs(false)) < lon - 0.5]).toEqual([true, true]);
  });
  it("likely nearly everywhere: only the edge of where it's less likely, and the words say which side that is", () => {
    const cells = square(1, 2, new Uint8Array(GRID.cols * GRID.rows).fill(9));
    expect([keyFor(cells, "rain", view).less, keyFor(square(1, 9), "rain", view).less, keyFor(cells, "storms", view).less]).toEqual([true, false, false]);
    const e = edgesFor(cells, "rain", box);
    // Neither dots nor dashes: they mean the other thing.
    expect(e.features.filter((f) => f.geometry.type !== "Point").every((f) => f.properties.kind === "dry")).toBe(true);
    const filled = e.features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry] : []));
    expect([[...NORMAN], [NORMAN[0] + 1.7, NORMAN[1]]].map(([lat, lon]) => filled.some((g) => geometryContains(g, { lat: lat!, lon: lon! })))).toEqual([true, false]);
    expect(words(e).map((w) => w.kind)).toEqual(expect.arrayContaining(["dry", "likely"]));
    expect(words(e).find((w) => w.kind === "dry")!.lat).toBeCloseTo(NORMAN[0], 0);
    // A patch too small for a line has no word either.
    expect(words(edgesFor(square(0.3, 0, new Uint8Array(GRID.cols * GRID.rows).fill(9)), "rain", box)).map((w) => w.kind)).not.toContain("dry");
  });
  it("the key turns round exactly when the map does", () => {
    // Patches of every size, so that many views are near the limit.
    const cells = new Uint8Array(GRID.cols * GRID.rows);
    for (let y = 0; y < GRID.rows; y++) for (let x = 0; x < GRID.cols; x++) cells[y * GRID.cols + x] = Math.max(0, Math.min(10, Math.round(5 + 3 * Math.sin(x / 61) + 3 * Math.cos(y / 47) + 2 * Math.sin((x + y) / 23))));
    const seen = { turned: 0, not: 0 };
    for (const [dw, dh] of [[2, 3], [5, 7], [9, 12]] as const)
      for (let west = -120; west < -72; west += dw * 3)
        for (let south = 26; south + dh < 49; south += dh * 0.8) {
          const at = { west, south, east: west + dw, north: south + dh };
          const drawn = edgesFor(cells, "rain", around(at)).features.some((f) => f.properties.kind === "dry");
          expect(keyFor(cells, "rain", at).less).toBe(drawn);
          seen[drawn ? "turned" : "not"]++;
        }
    expect([seen.turned > 8, seen.not > 8]).toEqual([true, true]);
  });
  it("where no radar looks is marked, and never lies in a line", () => {
    const e = edgesFor(square(1, 255), "rain", box);
    const blind = e.features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry] : []));
    const there = (lat: number, lon: number) => blind.some((g) => geometryContains(g, { lat, lon }));
    expect([there(...NORMAN), there(37, -100), lines(e, "likely").length]).toEqual([true, false, 0]);
    // The map says so in words, the key explains it, and the sentence for a place inside gives no chance.
    expect(words(e).filter((w) => w.kind === "unknown")).toHaveLength(1);
    expect(words(e).filter((w) => w.kind === "dry")).toEqual([]);
    expect([keyFor(square(1, 255), "rain", view).blind, keyFor(square(1, 9), "rain", view).blind]).toEqual([true, false]);
    // Not even gray, where the rest is likely.
    const around255 = edgesFor(square(1, 255, new Uint8Array(GRID.cols * GRID.rows).fill(9)), "rain", box);
    expect(around255.features.filter((f) => f.properties.kind === "dry" && f.geometry.type === "Polygon")).toEqual([]);
  });
  it("what it doesn't reach is hatched too, and more is drawn than is in view", () => {
    const hatched = (at: typeof view, lat: number, lon: number) => edgesFor(square(1, 9), "rain", around(at)).features.some((f) => f.properties.kind === "unknown" && f.geometry.type === "Polygon" && geometryContains(f.geometry, { lat, lon }));
    const [alaska, north, east] = [{ west: -170, east: -160, south: 60, north: 65 }, { west: -121, east: -116, south: 53, north: 57 }, { west: -63, east: -57, south: 44, north: 49 }];
    expect([hatched(alaska, 62, -165), hatched(north, 56, -118), hatched(north, 54, -118), hatched(east, 47, -58), hatched(east, 47, -62)]).toEqual([true, true, false, true, false]);
    expect([alaska, north, east, view].map((v) => keyFor(square(1, 9), "rain", v).blind)).toEqual([true, true, true, false]);
    expect([alaska, north].map((v) => keyFor(square(1, 9), "rain", v).all)).toEqual([true, false]);
    expect(reaches(box, view)).toBe(true);
    expect(reaches(box, { ...view, west: -104 })).toBe(false);
  });
});

describe("what may be shown", () => {
  const made = { time: NOW - 5 * MIN, cells: new Uint8Array(1) };
  it("nothing older than 15 minutes and nothing from the future", () => {
    expect([0, MAX_AGE_MS, MAX_AGE_MS + 1, -10 * MIN].map((age) => isFresh(NOW - age, NOW))).toEqual([true, true, false, false]);
    expect(nextHourState(true, made, made, true, NOW).status).toBe("ready");
    expect(nextHourState(true, made, made, false, NOW + 11 * MIN)).toEqual({ status: "old", map: null });
    expect(nextHourState(true, { time: NOW - 60 * MIN }, undefined, false, NOW).status).toBe("old");
  });
  it("off, missing, loading and failed are told apart", () => {
    expect([nextHourState(false, made, made, false, NOW), nextHourState(true, null, undefined, false, NOW), nextHourState(true, undefined, undefined, false, NOW), nextHourState(true, undefined, undefined, true, NOW)].map((s) => s.status)).toEqual(["off", "missing", "loading", "failed"]);
  });
  it("its lines are there on the newest scan and for the hour after it, not in the past and not over tonight's forecast", () => {
    const frames = [-20, -10, 0, 30, 60, 61, 280].map((m) => ({ time: NOW + m * MIN }));
    expect(frames.map((_, i) => inItsHour(frames, i, 3))).toEqual([false, false, true, true, true, false, false]);
    expect([inItsHour([], 0, 0), inItsHour(frames, 9, 3)]).toEqual([false, false]);
  });
  it("off unless someone turns it on", () => expect(DEFAULT_RADAR.showNextHour).toBe(false));
  it("anything else than its own file is refused", () => {
    expect(readNextHourList({ v: 1, time: NOW, file: `${NOW}.bin` }).time).toBe(NOW);
    for (const bad of [null, {}, { v: 2, time: NOW, file: `${NOW}.bin` }, { v: 1, time: NOW, file: "../../etc/passwd" }, { v: 1, time: "x", file: `${NOW}.bin` }]) expect(() => readNextHourList(bad)).toThrow();
    expect(() => readCells(new Uint8Array(10))).toThrow();
  });
});

it("no alert reads it", () => {
  for (const f of ["src/lib/alerting/extras.ts", "src/lib/opening.ts", "src/hooks/use-opening.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/next-?hour/i);
});
