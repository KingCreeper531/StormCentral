import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { listedCells, type StormOrder } from "./storm-list";

const NORMAN = { lat: 35.22, lon: -97.44 };
const NOW = Date.parse("2019-05-17T22:40:00Z");
/** A storm so many km from Norman; `toward`: heading straight for it at 30 kt. */
const cell = (id: string, km: number, more: Partial<StormCell> = {}, toward = false) =>
  ({ id, radar: "TLX", stormId: id, time: "2019-05-17T22:35:00Z", ...destination(NORMAN, 225, km), tvs: null, meso: null, severeHailProb: 80, hailProb: 90, maxHailIn: 1.5, vil: 50, maxDbz: 60, topKft: 40, motion: toward ? { fromDeg: 225, speedKt: 30 } : null, rangeKm: 80, ...more }) as StormCell;
const order = (cells: StormCell[], o: StormOrder = "nearest") => listedCells(cells, NORMAN, NOW, o).map((x) => x.c.id);

describe("the list of storms", () => {
  const cells = [
    cell("hawaii-tvs", 5_800, { tvs: "TVS" }),
    cell("coming-later", 40, {}, true),
    cell("hail-200", 200),
    cell("meso-120", 120, { meso: 9 }),
    cell("tvs-90", 90, { tvs: "TVS" }),
    cell("coming-soon", 20, {}, true),
    cell("etvs-60", 60, { tvs: "ETVS" }),
    cell("weak-10", 10, { severeHailProb: 5, maxHailIn: null }),
  ];

  it("has rotation within 60 miles first, then what's on its way, then the nearest", () => {
    expect(order(cells)).toEqual(["etvs-60", "tvs-90", "coming-soon", "coming-later", "meso-120", "hail-200", "hawaii-tvs"]);
  });
  it("counts 60 miles, not a little more", () => {
    expect(order([cell("coming", 20, {}, true), cell("tvs", 96, { tvs: "TVS" })])).toEqual(["tvs", "coming"]);
    expect(order([cell("coming", 20, {}, true), cell("tvs", 98, { tvs: "TVS" })])).toEqual(["coming", "tvs"]);
  });
  it("goes by strength when asked, for the whole country", () => {
    expect(order(cells, "strongest").slice(2)).toEqual(["hawaii-tvs", "tvs-90", "etvs-60", "meso-120", "hail-200"]);
  });
  it("leaves out weak ones that go elsewhere, and never a detected rotation", () => {
    expect(order(cells)).not.toContain("weak-10");
    const many = [...Array.from({ length: 20 }, (_, i) => cell(`hail-${i}`, 100 + i)), cell("far-tvs", 3_000, { tvs: "TVS" })];
    expect(order(many)).toHaveLength(13);
    expect(order(many).at(-1)).toBe("far-tvs");
  });
  it("has a storm that several radars list once, and still every detected rotation", () => {
    const twin = (id: string, radar: string, km: number, more: Partial<StormCell> = {}) => cell(id, km, { radar, ...more });
    const [one, ...rest] = listedCells([twin("a", "BOS", 120, { meso: 9 }), twin("b", "OKX", 123), twin("c", "GYX", 117)], NORMAN, NOW, "nearest");
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ c: { id: "a" }, level: 3 });
    expect([...one!.also].sort()).toEqual(["b", "c"]);
    // The soonest to come stands for it; a triangle on the map that its card doesn't lead to keeps its line.
    expect(order([twin("tvs", "BOS", 40, { tvs: "TVS" }), cell("comes", 38, { radar: "OKX" }, true)]).sort()).toEqual(["comes", "tvs"]);
  });
});
