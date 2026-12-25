import { describe, expect, it } from "vitest";
import { CELLS, MASK_SIZE, xOf, yOf, zonesIn } from "./mask";
import { cellsOf, femaMaps, latOf, lonOf, packZones, unpackZones } from "./mask-pack";
import { ZONE } from "./shown";

const square = (paint: (x: number, y: number) => number) => Uint8Array.from({ length: MASK_SIZE * MASK_SIZE }, (_, i) => paint(i % MASK_SIZE, Math.floor(i / MASK_SIZE)));

describe("packed squares", () => {
  it("come out as they went in, with long runs and single spots", () => {
    for (const zones of [square(() => ZONE.none), square((x, y) => (x * 7 + y * 13) % 5), square((x, y) => (y < 300 ? ZONE.high : x === 16 || x === 17 ? ZONE.levee : ZONE.other))]) {
      // As bytes: toEqual looks at a million values one by one, which takes seconds.
      expect(Buffer.from(unpackZones(packZones(zones))).equals(Buffer.from(zones))).toBe(true);
    }
    expect(packZones(square(() => ZONE.high)).length).toBeLessThan(5);
  });

  it("never pass for a square when something is missing or odd: blank would read as no risk", () => {
    const packed = packZones(square((x) => (x < 500 ? ZONE.high : ZONE.other)));
    expect(() => unpackZones(packed.subarray(0, packed.length - 1))).toThrow();
    expect(() => unpackZones(new Uint8Array())).toThrow();
    expect(() => unpackZones(Uint8Array.of(...packed, 0))).toThrow();
    expect(() => unpackZones(new TextEncoder().encode('{"error":"down"}'))).toThrow();
  });
});

it("knows which zones are in a part of the square", () => {
  const cells = cellsOf(square((x, y) => (x >= MASK_SIZE / 2 && y >= MASK_SIZE / 2 ? ZONE.unknown : x === 0 ? ZONE.high : ZONE.other)));
  expect(cells.length).toBe(CELLS * CELLS);
  expect(zonesIn(cells, 0.5, 0.5, 1, 1)).toBe(1 << ZONE.unknown);
  expect(zonesIn(cells, 0.25, 0, 1, 0.25)).toBe(1 << ZONE.other);
  expect(zonesIn(cells, 0, 0, 1, 1)).toBe((1 << ZONE.unknown) | (1 << ZONE.high) | (1 << ZONE.other));
});

describe("where FEMA maps", () => {
  const at = (lat: number, lon: number) => femaMaps(Math.floor(xOf(lon)), Math.floor(yOf(lat)));
  it("is the states and the territories", () => {
    for (const [lat, lon] of [[29.95, -90.07], [21.3, -157.86], [61.2, -149.9], [18.45, -66.1], [13.45, 144.75], [-14.3, -170.7], [52.9, 173.1]] as const) expect(at(lat, lon), `${lat},${lon}`).toBe(true);
    for (const [lat, lon] of [[51.5, 0], [53.5, -113.5], [19.4, -99.1], [0, 0]] as const) expect(at(lat, lon), `${lat},${lon}`).toBe(false);
    for (const [x, y] of [[-1, 5], [8192, 3000], [2046.5, 3381], [NaN, 1]] as const) expect(femaMaps(x, y)).toBe(false);
  });
  it("counts tiles like every web map", () => {
    expect([Math.floor(xOf(-90.07)), Math.floor(yOf(29.95))]).toEqual([2046, 3381]);
    expect(xOf(lonOf(2046))).toBeCloseTo(2046, 6);
    expect(yOf(latOf(3381))).toBeCloseTo(3381, 6);
  });
});
