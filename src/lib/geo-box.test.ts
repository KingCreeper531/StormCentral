import type { Geometry } from "geojson";
import { describe, expect, it } from "vitest";
import { destination, distanceToGeometryKm, type PolygonalGeometry } from "./geo";
import { mayBeWithin, measure } from "./geo-box";

/** The same numbers each time. */
function dice(seed: number) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

it("measures every kind of shape, and the same one only once", () => {
  const at = [[1, 2], [3, -4], [-5, 6]];
  const box = [-5, -4, 3, 6];
  for (const g of [
    { type: "LineString", coordinates: at },
    { type: "MultiPoint", coordinates: at },
    { type: "Polygon", coordinates: [at.slice(0, 1), at.slice(1)] },
    { type: "MultiLineString", coordinates: [at.slice(0, 2), at.slice(2)] },
    { type: "MultiPolygon", coordinates: [[at.slice(0, 1)], [at.slice(1, 2), at.slice(2)]] },
  ] as Geometry[]) {
    expect(measure(g), g.type).toEqual({ box, points: 3 });
    expect(measure(g)).toBe(measure(g));
  }
  expect(measure({ type: "Point", coordinates: [7, 8] })).toEqual({ box: [7, 8, 7, 8], points: 1 });
});

describe("mayBeWithin", () => {
  const box = (w: number, s: number, e: number, n: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

  it("never rules out a shape that is near, wherever on Earth", () => {
    const roll = dice(7);
    let [near, ruledOut] = [0, 0];
    for (let i = 0; i < 20_000; i++) {
      const p = { lat: roll() * 178 - 89, lon: roll() * 360 - 180 };
      const km = 10 ** (roll() * 3);
      const middle = destination(p, roll() * 360, km * roll() * 3);
      const size = roll() * 200;
      const ring = [0, 72, 144, 216, 288].map((deg) => destination(middle, deg + roll() * 60, size * (0.2 + roll())));
      // As the sources write it: on past the date line instead of jumping, or jumping.
      const first = ring[0]!.lon;
      const points = ring.map((q) => [i % 2 ? q.lon : first + ((((q.lon - first + 180) % 360) + 360) % 360) - 180, q.lat]);
      const g: PolygonalGeometry = i % 3 ? { type: "Polygon", coordinates: [points] } : { type: "MultiPolygon", coordinates: [[points]] };
      const within = distanceToGeometryKm(g, p) <= km;
      const may = mayBeWithin(g, p, km);
      if (within) near++;
      if (!may) ruledOut++;
      expect(within && !may, `${JSON.stringify(g)} ${JSON.stringify(p)} ${km}`).toBe(false);
    }
    expect(near).toBeGreaterThan(2_000);
    expect(ruledOut).toBeGreaterThan(4_000);
  });

  it("rules out what is far north, south, east or west, also over the date line", () => {
    const p = { lat: 35, lon: -97 };
    for (const far of [box(-98, 40, -96, 41), box(-98, 28, -96, 30), box(-90, 34, -89, 36), box(-110, 34, -105, 36)]) expect(mayBeWithin(far, p, 160)).toBe(false);
    for (const near of [box(-98, 36, -96, 37), box(-95.9, 34, -95, 36), box(-98, 34, -96, 36)]) expect(mayBeWithin(near, p, 160)).toBe(true);
    const adak = { lat: 51.9, lon: 179.9 };
    expect(mayBeWithin(box(-179.9, 51, -179, 52), adak, 50)).toBe(true);
    expect(mayBeWithin(box(-170, 51, -169, 52), adak, 50)).toBe(false);
  });

  it("says yes to a shape that goes around the world, and no to an empty one", () => {
    expect(mayBeWithin(box(-179, 50, 179, 60), { lat: 55, lon: 0 }, 10)).toBe(true);
    expect(mayBeWithin({ type: "Polygon", coordinates: [] }, { lat: 55, lon: 0 }, 10)).toBe(false);
  });
});
