import { describe, expect, it } from "vitest";
import type { DrivePoint } from "./alerts-along";
import { floodingAlong, isFlashFlood, sameRoad } from "./flooding";

/** East along 30° N, some 9.6 km a step: 50 km on TX 485 and then on US 77. */
const line: DrivePoint[] = Array.from({ length: 11 }, (_, i) => [30, -97 + i * 0.1, i * 400, i * 9.63]);
const roads: [string, number][] = [["TX 485", 48.15], ["US 77", 48.15]];
const all = { geometry: { type: "Polygon" as const, coordinates: [[[-97.5, 29.5], [-95.5, 29.5], [-95.5, 30.5], [-97.5, 30.5], [-97.5, 29.5]]] } };
const at = (lon: number, road: string, more = {}) => ({ lat: 30.0002, lon, road, creek: `Creek ${lon}`, rate: 3, ...more });
const found = (crossings: ReturnType<typeof at>[], floods = [all]) => floodingAlong(line, roads, 0, floods, crossings).roads.map((r) => [r.road, Math.round(r.km / 10)]);

describe("roads that go under water on the way", () => {
  it("names our own road's, with how far on", () => {
    expect(found([at(-96.42, "US-77"), at(-96.81, "FM 485")])).toEqual([["FM 485", 1], ["US-77", 5]]);
  });

  it("not a side street's beside it, another number's, one off the line, one where the way is on another road, or one without a warning", () => {
    expect(found([at(-96.81, "Elm St"), at(-96.8, "County Road 485"), at(-96.79, "FM 48"), at(-96.78, "FM 485", { lat: 30.002 }), at(-96.3, "FM 485")])).toEqual([]);
    expect(found([at(-96.81, "FM 485")], [])).toEqual([]);
    expect(found([at(-96.81, "FM 485")], [{ geometry: { type: "Polygon", coordinates: [[[-96.5, 29.5], [-95.5, 29.5], [-95.5, 30.5], [-96.5, 29.5]]] } }])).toEqual([]);
  });

  it("two carriageways once, and of very many the worst, in the order of the way", () => {
    expect(found([at(-96.81, "FM 485", { creek: "Elm Creek" }), at(-96.8099, "FM 485", { creek: "Elm Creek", lat: 29.9999 })])).toHaveLength(1);
    const many = Array.from({ length: 9 }, (_, i) => at(-96.95 + i * 0.05, "FM 485", { rate: i === 8 ? 1 : 3 }));
    const got = floodingAlong(line, roads, 0, [all], many);
    expect([got.roads.length, got.more, got.roads.at(-1)!.rate]).toEqual([6, true, 1]);
  });

  it("knows a road by the inventory's many ways to write it, and leaves out frontage roads", () => {
    for (const [a, b] of [["SH 17", "TX 17"], ["US-54", "US 54"], ["Rte I90", "I 90"], ["RTE 6", "US 6"], ["SR 0166", "PA 166"], ["U.S. Highway 101", "US 101"], ["K-96 Hwy", "KS 96"], ["NM-41", "NM 41"], ["WYO 230", "WY 230"], ["M-21", "MI 21"], ["Nd Highway 18", "ND 18"], ["Interstate 5 Nb", "I 5"]] as const) expect([a, sameRoad(a, b)]).toEqual([a, true]);
    for (const [a, b] of [["IH 45 Wfr", "I 45"], ["IH 10 Eb Fr", "I 10"], ["US 281 Fr", "US 281"], ["Old Highway 66", "KY 66"], ["CR 340", "FL 340"], ["CR462(Haleyville)", "NJ 462"], ["SR 45", "I 45"], ["US 50", "CO 50"], ["County Route 60/28", "US 60"], ["Main St", "US 60"], ["T-477", "PA 477"], ["E 90 St", "OK 90"], ["NE 50th", "WA 50"], ["S-8-598", "SC 8"], ["FDR 25", "MT 25"], ["FM 17", "KS 17"], ["I-94 Bl", "I 94"], ["FM 485", ""]] as const) expect([a, sameRoad(a, b)]).toEqual([a, false]);
  });

  it("only below flash flood warnings", () => {
    expect(["Flash Flood Warning", "Flash Flood Emergency", "Flash Flood Watch", "Flood Warning"].map((event) => isFlashFlood({ event }))).toEqual([true, true, false, false]);
  });
});
