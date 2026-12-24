import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { nextHourState } from "@/hooks/use-next-hour";
import { translator } from "@/lib/i18n";
import { ES } from "@/lib/i18n/es";
import { loadWords } from "@/lib/i18n/words";
import { DEFAULT_RADAR } from "@/store/app-store";
import { isFresh, MAX_AGE_MS } from "./fresh";
import { frameFor, GRID, paint, readCells, readNextHourList, stepOf, STEPS, stillGood, toldAt, type NextHourKind, type Told } from "./next-hour";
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
    for (const kind of ["rain", "storms"] as NextHourKind[])
      for (const x of told) {
        const en = toldWords(x, kind, "Norman", "5:02 PM", translator("en"));
        const es = toldWords(x, kind, "Norman", "las 5:02 p. m.", translator("es"));
        expect(en).toContain("Norman");
        expect(es).toContain("Norman");
        expect(es).not.toBe(en);
        expect(`${en} ${es}`).not.toMatch(/warning|danger|shelter|take cover|aviso|peligro|\{/i);
      }
    expect(toldWords({ state: "chance", tenths: 6 }, "rain", "Norman", "5:02 PM", translator("en"))).toBe("Norman: rain likely by 5:02 PM, about 6 in 10.");
    expect(toldWords({ state: "chance", tenths: 2 }, "rain", "Norman", "5:02 PM", translator("en"))).toBe("Norman: rain unlikely by 5:02 PM, less than 3 in 10.");
  });
  it("what it can't do and how often it's right have their Spanish", () => {
    for (const line of [NEXT_HOUR_LIMITS, ...HOW_OFTEN.rain, ...HOW_OFTEN.storms, ...STEPS.map((s) => s.word)]) expect(ES[line], line).toBeTruthy();
  });
});

describe("on the map", () => {
  it("under 3 in 10 nothing is drawn", () => {
    expect([0, 2, 3, 4, 5, 7, 8, 10].map((n) => stepOf(n)?.word ?? null)).toEqual([null, null, "Maybe", "Maybe", "Likely", "Likely", "Very likely", "Very likely"]);
  });
  it("rain that was there already stays clear", () => {
    const p = paint(new Uint8Array(GRID.cols * GRID.rows).fill(11), "rain", frameFor({ west: -99, east: -96, south: 34, north: 36.5 })!);
    expect(p.pixels.every((v) => v === 0)).toBe(true);
  });
  it("a cell is painted where it is, close in and from afar", () => {
    const cells = new Uint8Array(GRID.cols * GRID.rows);
    // Two degrees around Norman.
    for (let y = 0; y < GRID.rows; y++) for (let x = 0; x < GRID.cols; x++) if (Math.abs(GRID.north - (y + 0.5) * GRID.cell - NORMAN[0]) < 1 && Math.abs(GRID.west + (x + 0.5) * GRID.cell - NORMAN[1]) < 1) cells[y * GRID.cols + x] = 9;
    const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    for (const view of [{ west: -99, east: -96, south: 34, north: 36.5 }, { west: -140, east: -50, south: 15, north: 60 }]) {
      const p = paint(cells, "rain", frameFor(view)!);
      expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(2048);
      const alpha = (lat: number, lon: number) => {
        const x = Math.floor(((lon - p.box.west) / (p.box.east - p.box.west)) * p.width);
        const y = Math.floor(((mercator(p.box.north) - mercator(lat)) / (mercator(p.box.north) - mercator(p.box.south))) * p.height);
        return p.pixels[(y * p.width + x) * 4 + 3];
      };
      expect([alpha(...NORMAN), alpha(NORMAN[0] + 0.9, NORMAN[1] - 0.9), alpha(NORMAN[0] - 0.9, NORMAN[1] + 0.9)]).toEqual([235, 235, 235]);
      expect([alpha(NORMAN[0] + 1.1, NORMAN[1]), alpha(NORMAN[0] - 1.1, NORMAN[1]), alpha(NORMAN[0], NORMAN[1] - 1.1)]).toEqual([0, 0, 0]);
    }
  });
  it("it's painted again only when the view leaves it or needs it finer", () => {
    const view = { west: -99, east: -96, south: 34, north: 36.5 };
    const had = frameFor(view)!;
    const good = (v: typeof view) => stillGood(had, v, frameFor(v)!);
    expect(good({ ...view, west: -99.3, east: -96.3 })).toBe(true);
    expect(good({ ...view, west: -101, east: -98 })).toBe(false);
    const all = { west: -140, east: -50, south: 15, north: 60 };
    expect(stillGood(frameFor(all)!, { ...all, west: -141 }, frameFor({ ...all, west: -141 })!)).toBe(true);
    expect(stillGood(frameFor(all)!, view, had)).toBe(false);
    expect(frameFor({ west: -160, east: -150, south: 60, north: 65 })).toBeNull();
  });
});

describe("what may be shown", () => {
  const made = { time: NOW - 5 * MIN, cells: new Uint8Array(1) };
  it("nothing older than 20 minutes and nothing from the future", () => {
    expect([0, MAX_AGE_MS, MAX_AGE_MS + 1, -10 * MIN].map((age) => isFresh(NOW - age, NOW))).toEqual([true, true, false, false]);
    expect(nextHourState(true, made, made, true, NOW).status).toBe("ready");
    expect(nextHourState(true, made, made, false, NOW + 16 * MIN)).toEqual({ status: "old", map: null });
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
