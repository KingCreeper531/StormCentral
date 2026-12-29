import { describe, expect, it } from "vitest";
import { type Edge, fileOf } from "./made-roads";
import { Roads } from "./roads";

/**
 *  0 ──A── 1 ──B── 2 ──C── 3   along 40° N, a degree (85 km) each, an hour
 *          └───D───┘           a faster way around the north, one way to the east
 */
const at = (k: number): [number, number] => [40, -100 + k];
const edge = (u: number, v: number, ref: string, extra: Partial<Edge> = {}): Edge => ({ u, v, line: [at(u), at(v)], there: 3600, back: 3600, km: 85, ref, ...extra });
const roads = Roads.read(fileOf(4, [edge(0, 1, "US 1"), edge(1, 2, "US 2"), edge(2, 3, "US 3"), edge(1, 2, "I 4", { line: [at(1), [40.3, -98.5], at(2)], there: 3000, back: 0, km: 110 })]));
const place = (lon: number, lat = 40) => ({ lat, lon });
const refs = (w: ReturnType<Roads["way"]>) => w!.roads.map(([r]) => r);

describe("the way over the roads", () => {
  it("is the quickest, and keeps to one-way roads", () => {
    const east = roads.way(place(-100), place(-97))!;
    expect(refs(east)).toEqual(["US 1", "I 4", "US 3"]);
    expect(east.seconds).toBeCloseTo(10_200, 0);
    expect(east.km).toBeCloseTo(280, 0);
    expect(refs(roads.way(place(-97), place(-100)))).toEqual(["US 3", "US 2", "US 1"]);
  });

  it("begins and ends in the middle of a road, also far from any junction", () => {
    const w = roads.way(place(-99.75), place(-97.5))!;
    expect(w.seconds).toBeCloseTo(3600 * 0.75 + 3000 + 1800, 0);
    expect(w.line[0]!.slice(0, 2).map((v) => +v.toFixed(2))).toEqual([40, -99.75]);
    expect(w.line.at(-1)!.slice(0, 2).map((v) => +v.toFixed(2))).toEqual([40, -97.5]);
    // Both on one stretch.
    const short = roads.way(place(-99.75), place(-99.25))!;
    expect(short.seconds).toBeCloseTo(1800, 0);
    expect(short.line.map((q) => +q[1].toFixed(2))).toEqual([-99.75, -99.25]);
    expect(roads.way(place(-99.25), place(-99.75))!.seconds).toBeCloseTo(1800, 0);
  });

  it("has a line whose times and kilometres only go up, to the whole of it", () => {
    const w = roads.way(place(-99.9), place(-97.2))!;
    for (let i = 1; i < w.line.length; i++) for (const k of [2, 3] as const) expect(w.line[i]![k]).toBeGreaterThanOrEqual(w.line[i - 1]![k]);
    expect(w.line.at(-1)![2]).toBeCloseTo(w.seconds, 0);
    expect(w.line.at(-1)![3]).toBeCloseTo(w.km, 1);
  });

  it("goes around what is closed, and says when there's no other way", () => {
    const [fast] = roads.edgesNear(40.3, -98.5, 2.5, ["I 4"]);
    expect(refs(roads.way(place(-100), place(-97), new Set([fast!])))).toEqual(["US 1", "US 2", "US 3"]);
    expect(roads.way(place(-100), place(-97), new Set(roads.edgesNear(40, -98.5, 2.5, []).concat(fast!)))).toBeNull();
    expect(roads.edgesNear(40.3, -98.5, 2.5, ["US 2"])).toEqual([]);
  });

  it("counts the way from a place to the road, and gives up far from any", () => {
    const w = roads.way(place(-99.5, 40.1), place(-97))!;
    expect(w.off[0]).toBeCloseTo(11.1, 0);
    expect(w.line[0]![2]).toBeGreaterThan(1000);
    expect(roads.way(place(-99.5, 41), place(-97))).toBeNull();
  });

  it("finds the roads of an area by their lines", () => {
    const north = (line: [number, number][]) => line.some(([lat]) => lat > 40.2);
    const found = roads.edgesWhere([[39, -101, 41, -96]], north);
    expect(refs(roads.way(place(-100), place(-97), found))).toEqual(["US 1", "US 2", "US 3"]);
    expect(roads.edgesWhere([[30, -101, 31, -96]], () => true).size).toBe(0);
  });
});
