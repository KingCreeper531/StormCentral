import { describe, expect, it } from "vitest";
import { grownIn, squareAt, squaresOf, validSquare, within, type Rings } from "./squares";

const box = (west: number, south: number, east: number, north: number): number[][] => [[west, south], [east, south], [east, north], [west, north], [west, south]];
const sorted = (s: Iterable<string>) => [...s].sort();

/** The same every time. */
function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

describe("squares", () => {
  it("are a quarter of a degree, named by their southwest corner", () => {
    expect(squareAt(33.98, -81.03)).toBe("135:-325");
    expect(squareAt(33.75, -81.25)).toBe("135:-325");
    expect(squareAt(33.74999, -81.25001)).toBe("134:-326");
    expect(squareAt(-14.3, -170.7)).toBe("-58:-683");
    expect(squareAt(51.9, 180)).toBe(squareAt(51.9, -180));
  });

  it("have one name each, and only the ones on Earth", () => {
    expect(validSquare("135:-325")).toBe("135:-325");
    expect(validSquare("-360:-720")).toBe("-360:-720");
    expect(validSquare("359:719")).toBe("359:719");
    expect(validSquare("-0:007")).toBe("0:7");
    for (const wrong of ["360:0", "-361:0", "0:720", "0:-721", "1.5:2", "135:-325 ", "135", "", 135, null, ["135:-325"]]) expect(validSquare(wrong)).toBeNull();
  });

  it("of a warning are all it touches, however small, and at the edge both", () => {
    expect(sorted(squaresOf([box(-81.1, 33.8, -81.05, 33.9)]))).toEqual(["135:-325"]);
    expect(sorted(squaresOf([box(-81.1, 33.8, -80.9, 33.9)]))).toEqual(["135:-324", "135:-325"]);
    expect(sorted(squaresOf([box(-81.25, 33.75, -81.0, 34.0)]))).toHaveLength(9);
    // One around whole squares has those too.
    expect(squaresOf([box(-82.1, 32.9, -79.9, 35.1)]).size).toBe(10 * 10);
  });

  it("of every point inside are among them, for any shape", () => {
    const next = random(7);
    let inside = 0;
    for (let shape = 0; shape < 150; shape++) {
      const [lat, lon] = [20 + next() * 45, -170 + next() * 340];
      const size = 0.1 + next() * 3;
      const corners = 3 + Math.floor(next() * 12);
      // Not always round: some turn in on themselves.
      const ring = Array.from({ length: corners }, (_, i) => {
        const [angle, out] = [(2 * Math.PI * i) / corners, size * (0.2 + next())];
        return [lon + out * Math.cos(angle), lat + out * Math.sin(angle)];
      });
      const rings: Rings = [[...ring, ring[0]!], box(lon - size / 8, lat - size / 8, lon + size / 8, lat + size / 8)];
      const squares = squaresOf(rings);
      for (let i = 0; i < 200; i++) {
        const [y, x] = [lat + (next() - 0.5) * 3 * size, lon + (next() - 0.5) * 3 * size];
        if (!within(rings, y, x)) continue;
        inside++;
        expect(squares.has(squareAt(y, x)), `${y}, ${x} in ${JSON.stringify(rings)}`).toBe(true);
      }
    }
    expect(inside).toBeGreaterThan(3000);
  });

  it("go on past the date line", () => {
    const rings = [[[179.8, 51.6], [-179.8, 51.6], [-179.8, 51.7], [179.8, 51.7], [179.8, 51.6]]];
    expect(sorted(squaresOf(rings))).toEqual(["206:-720", "206:719"]);
    expect([179.9, -179.9, 180, 179.7, 0].map((lon) => within(rings, 51.65, lon))).toEqual([true, true, true, false, false]);
  });

  it("leave out a hole that fills a square, and what is in it is outside", () => {
    const rings = [box(-82, 33, -80, 35), box(-81.6, 33.4, -80.4, 34.6)];
    expect(squaresOf(rings).has(squareAt(34.1, -81.1))).toBe(false);
    expect(within(rings, 34.1, -81.1)).toBe(false);
    expect(within(rings, 33.1, -81.1)).toBe(true);
  });
});

describe("grownIn", () => {
  const before = box(-81.2, 33.8, -80.8, 34.2);

  it("is nowhere for the same shape or a smaller one, and everywhere for the first", () => {
    expect(grownIn([before], [[before]]).size).toBe(0);
    expect(grownIn([box(-81.1, 33.9, -80.9, 34.1)], [[before]]).size).toBe(0);
    expect(grownIn([before], [])).toEqual(squaresOf([before]));
  });

  it("is where it reaches further, also inside a square that was told before", () => {
    expect(sorted(grownIn([box(-81.2, 33.8, -80.78, 34.2)], [[before]]))).toEqual(["135:-324", "136:-324"]);
    // Two that cover it together.
    expect(grownIn([before], [[box(-81.2, 33.8, -81, 34.2)], [box(-81, 33.8, -80.8, 34.2)]]).size).toBe(0);
  });
});
