import { describe, expect, it } from "vitest";
import { readTile, writeTile, type Kind } from "../own-map/mvt";
import { packLine, unpack, type PastTornado } from "./format";
import { FEW_HOUSES, leastHouses, middleOf, minuteOfMost, NEIGHBORHOOD, rateHouses, shapes, stretchAt } from "./houses";
import { plane } from "./line";
import { ribbon, ribbonSteps, sideView } from "./view";

/** Zoom 14 around Moore, Oklahoma. */
const TILE = [14, 3754, 6473] as const;
const lon = (u: number) => ((TILE[1] + u) / 2 ** 14) * 360 - 180;
const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (TILE[2] + v)) / 2 ** 14))) * 180) / Math.PI;
const start = { lat: lat(0.5), lon: lon(0.25) };
const geo = plane(start);
const x = unpack({ i: 1, n: "A", g: "OK", z: 6, d: [0, 10], r: 4, l: 1, w: 200, a: [0, 0, 0, 0], p: packLine([start, geo.from([1000, 0])]), t: [[0, 0], [1000, 10]], b: [[0, 0, 1, 2, 0, 0, 1], [2, -1, 3]], s: "4", k: [] });

/** A square house of 20 units whose corner is there, in the tile's own numbers. */
const zz = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);
const bytes = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...bytes(n >> 7)]);
const house = ([east, north]: readonly [number, number], props = {}) => {
  const p = geo.from([east, north]);
  const n = 2 ** 14;
  const [u, v] = [((p.lon + 180) / 360) * n - TILE[1], ((1 - Math.asinh(Math.tan((p.lat * Math.PI) / 180)) / Math.PI) / 2) * n - TILE[2]].map((w) => Math.round(w * 4096) - 10) as [number, number];
  return { type: 3 as Kind, props, shape: Uint8Array.from([9, zz(u), zz(v), 26, zz(20), zz(0), zz(0), zz(20), zz(-20), zz(0), 15].flatMap(bytes)) };
};
/** What becomes of these houses, each in a crowd of FEW_HOUSES unless said otherwise. */
const colors = (p: PastTornado, blocks: boolean, at: [number, number][], crowd = FEW_HOUSES) => {
  const features = [...at, ...at.flatMap((q) => Array.from({ length: crowd - 1 }, () => q))].map((q) => house(q, { h: 5 }));
  return readTile(rateHouses(writeTile([{ name: "buildings", extent: 4096, features }]), TILE, shapes(p, blocks), leastHouses(p, blocks)))[0]!.features.slice(0, at.length).map((f) => f.props.e);
};
const rated = (blocks: boolean, ...at: [number, number][]) => colors(x, blocks, at);

describe("houses along a past tornado's path", () => {
  it("have the rating of their block, and none where no block is", () => {
    expect(middleOf(house([0, 0]).shape).every((v) => v > 0 && v < 4096)).toBe(true);
    expect(rated(true, [100, 100], [500, -100], [300, 100], [100, 900])).toEqual([4, 0, undefined, undefined]);
  });
  it("stay gray where only a few stand: a color would point at them", () => {
    expect(colors(x, true, [[100, 100]], FEW_HOUSES - 1)).toEqual([undefined]);
    expect(colors(x, false, [[300, 50]], FEW_HOUSES - 1)).toEqual([undefined]);
    // Where people were hurt, a stretch needs a neighborhood; a block is one among at least five already.
    expect(colors({ ...x, h: 2 }, false, [[300, 50]], NEIGHBORHOOD - 1)).toEqual([undefined]);
    expect(colors({ ...x, h: 2 }, false, [[300, 50]], NEIGHBORHOOD)).toEqual([4]);
    expect(colors({ ...x, h: 2 }, true, [[100, 100]])).toEqual([4]);
    // The parts of one building are one house.
    const parts = Array.from({ length: 30 }, () => house([100, 100], { kind: "building_part" }));
    expect(readTile(rateHouses(writeTile([{ name: "buildings", extent: 4096, features: [house([100, 100]), ...parts] }]), TILE, shapes(x, true), FEW_HOUSES))[0]!.features.some((f) => "e" in f.props)).toBe(false);
  });
  it("have that of their stretch where the path is drawn", () => expect(rated(false, [300, 50], [300, 150])).toEqual([4, undefined]));
  it("keep all else that is known of them, and a tile far from the path stays as it is", () => {
    const tile = writeTile([{ name: "buildings", extent: 4096, features: Array.from({ length: FEW_HOUSES }, () => house([100, 100], { h: 7, p: 1 })) }]);
    expect(readTile(rateHouses(tile, TILE, shapes(x, true), FEW_HOUSES))[0]!.features[0]!.props).toEqual({ h: 7, p: 1, e: 4 });
    expect(rateHouses(tile, [14, 100, 100], shapes(x, true), FEW_HOUSES)).toBe(tile);
  });
  it("have none on a stretch with fewer than three ratings", () => {
    const few = { ...x, s: "." };
    expect(readTile(rateHouses(writeTile([{ name: "buildings", extent: 4096, features: [house([300, 50])] }]), TILE, shapes(few, false), 1))[0]!.features[0]!.props).toEqual({});
  });
});

it("a long path has at most 24 stretches when all of it is on the screen, and the survey's own close in", () => {
  const long = { ...x, path: [start, geo.from([265_000, 0])], s: "1.3.".repeat(66) };
  const steps = ribbonSteps(long);
  expect(ribbon(long, steps[0]!.join).length).toBeLessThanOrEqual(24);
  expect(ribbon(long, steps[0]!.join).every((p) => p.rating === 3)).toBe(true);
  expect(steps.at(-1)!.join).toBe(1);
  for (let i = 1; i < steps.length; i++) expect(steps[i]!.from).toBe(steps[i - 1]!.to);
});

it("the map in 3D is looked at from the side, with north away from one", () => {
  const to = (e: number, n: number) => sideView({ ...x, path: [start, geo.from([e, n])] });
  expect([to(1000, 0), to(-1000, 0), to(1000, 1000), to(1000, -1000)]).toEqual([0, 0, -45, 45]);
});

it("the map in 3D begins where the strongest damage lies together", () => {
  // One EF4 near the start, three side by side farther on.
  expect(minuteOfMost({ ...x, path: [start, geo.from([10_000, 0])], t: [[0, 0], [10_000, 10]], s: "14......444." })).toBe(8);
  // Where people were hurt it doesn't fly to one single place.
  expect(minuteOfMost({ ...x, h: 2, path: [start, geo.from([10_000, 0])], t: [[0, 0], [10_000, 10]], s: "14...1..1." })).toBeNull();
  expect(minuteOfMost({ ...x, s: undefined })).toBeNull();
});

it("a stretch's color is said to be the strongest there, and whether blocks in it were less", () => {
  expect(stretchAt(x, 0.5)).toEqual({ rating: 4, less: true });
  expect(stretchAt({ ...x, b: [[0, 0, 0, 0, 0, 0, 3]] }, 0.5)).toEqual({ rating: 4, less: false });
  expect(stretchAt({ ...x, s: "4." }, 0.9)).toEqual({ rating: -1, less: false });
  expect(stretchAt({ ...x, s: undefined }, 0.5)).toBeNull();
});

it("a stretch is only as wide as the survey's ratings lie there, not as the tornado at its widest", () => {
  const wide = { ...x, w: 2600, s: "4", q: [2, 1] };
  const color = (p: PastTornado, ...at: [number, number][]) => colors(p, false, at);
  // The path runs east: north of it is its left.
  expect(color(wide, [500, 70], [500, 130], [500, -30], [500, -80])).toEqual([4, undefined, 4, undefined]);
  expect(color({ ...wide, q: undefined }, [500, 900])).toEqual([4]);
});
