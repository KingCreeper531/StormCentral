import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { nextHourState } from "@/hooks/use-next-hour";
import { geometryContains } from "@/lib/geo";
import { translator } from "@/lib/i18n";
import { ES } from "@/lib/i18n/es";
import { loadWords } from "@/lib/i18n/words";
import { DEFAULT_RADAR } from "@/store/app-store";
import { isFresh, MAX_AGE_MS } from "./fresh";
import { around, edgesFor, reaches, type EdgeKind, type Edges } from "./edges";
import { GRID, readCells, readNextHourList, stepOf, STEPS, toldAt, type NextHourKind, type Told } from "./next-hour";
import { HOW_OFTEN, NEXT_HOUR_LIMITS, toldWords } from "./words";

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
    expect(say(chance(4), "en", "rain", true)).toBe("Norman: maybe rain or snow by 5:02 PM, about 4 in 10.");
  });
  it("what it can't do and how often it's right have their Spanish", () => {
    for (const line of [NEXT_HOUR_LIMITS, ...HOW_OFTEN.rain, ...HOW_OFTEN.storms, ...STEPS.map((s) => s.word)]) expect(ES[line], line).toBeTruthy();
  });
});

describe("on the map", () => {
  const box = { west: -101, east: -94, south: 32, north: 38 };
  /** A value for everything within `half` degrees of Norman, on ground where it says `rest`. */
  const square = (half: number, value: number, rest = 0) => {
    const cells = new Uint8Array(GRID.cols * GRID.rows).fill(rest);
    for (let y = 0; y < GRID.rows; y++) for (let x = 0; x < GRID.cols; x++) if (Math.abs(GRID.north - (y + 0.5) * GRID.cell - NORMAN[0]) < half && Math.abs(GRID.west + (x + 0.5) * GRID.cell - NORMAN[1]) < half) cells[y * GRID.cols + x] = value;
    return cells;
  };
  const inside = (e: Edges, kind: EdgeKind, lat: number, lon: number) => e.features.some((f) => f.properties.kind === kind && f.geometry.type === "MultiPolygon" && geometryContains(f.geometry, { lat, lon }));
  it("says likely from 5 in 10 and very likely from 8", () => {
    expect([0, 2, 3, 4, 5, 7, 8, 10].map((n) => stepOf(n)?.word ?? null)).toEqual([null, null, "Maybe", "Maybe", "Likely", "Likely", "Very likely", "Very likely"]);
  });
  it("the lines go around what they say, within a few kilometers", () => {
    const e = edgesFor(square(1, 9), "rain", box);
    for (const kind of ["likely", "very"] as const) {
      for (const [dy, dx] of [[0, 0], [0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]] as const) expect(inside(e, kind, NORMAN[0] + dy, NORMAN[1] + dx), `${kind} ${dy} ${dx}`).toBe(true);
      for (const [dy, dx] of [[1.15, 0], [-1.15, 0], [0, 1.15], [0, -1.15]] as const) expect(inside(e, kind, NORMAN[0] + dy, NORMAN[1] + dx), `${kind} ${dy} ${dx}`).toBe(false);
    }
    const maybe = edgesFor(square(1, 6), "rain", box);
    // The word stands inside what it says.
    const words = (x: Edges) => x.features.flatMap((f) => (f.geometry.type === "Point" ? [[f.properties.kind, ...f.geometry.coordinates.map(Math.round)]] : []));
    expect([words(e), words(maybe)]).toEqual([[["very", -97, 35]], [["likely", -97, 35]]]);
    expect([inside(maybe, "likely", ...NORMAN), inside(maybe, "very", ...NORMAN)]).toEqual([true, false]);
    expect(edgesFor(square(1, 4), "rain", box).features.every((f) => f.geometry.coordinates.length === 0)).toBe(true);
  });
  it("a hole stays a hole, and rain that was there already isn't one", () => {
    const hole = square(1.5, 0, 9);
    expect([inside(edgesFor(hole, "rain", box), "very", ...NORMAN), inside(edgesFor(hole, "rain", box), "very", 37.5, -100.5)]).toEqual([false, true]);
    expect(inside(edgesFor(square(1.5, 11, 9), "rain", box), "very", ...NORMAN)).toBe(true);
  });
  it("where no radar looks is marked, and never lies in a line", () => {
    const e = edgesFor(square(1, 255), "rain", box);
    expect([inside(e, "unknown", ...NORMAN), inside(e, "unknown", 37, -100), inside(e, "likely", ...NORMAN)]).toEqual([true, false, false]);
  });
  it("nothing in a box the map doesn't reach, and more is drawn than is in view", () => {
    expect(edgesFor(square(1, 9), "rain", { west: -170, east: -160, south: 60, north: 65 }).features).toEqual([]);
    expect(reaches(around(box), box)).toBe(true);
    expect(reaches(around(box), { ...box, west: -104 })).toBe(false);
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
