import { describe, expect, it } from "vitest";
import { nameOf } from "./naming";
import { cornerOf, SQUARE_STEPS, squareOf, type NameSquare, type Outline, type Town } from "./squares";

// A made-up square at 35 N, 97.5 W: a town in its southwest, a lake in the town's east, the county over all of it.
const at = (x: number, y: number) => ({ lat: 35 + (y / SQUARE_STEPS) * 0.5, lon: -97.5 + (x / SQUARE_STEPS) * 0.5 });
const box = (name: string, state: string, x: number, y: number, w: number, h: number): Outline => [name, state, [[x, y, w, 0, 0, h, -w, 0]]];
const near: Town[] = [
  ["Norman", "OK", at(400, 400).lat, at(400, 400).lon, 153, 1],
  ["Etowah", "OK", at(1700, 1700).lat, at(1700, 1700).lon, 65, 1],
];
const square: NameSquare = {
  towns: [box("Norman", "OK", 100, 100, 600, 600)],
  counties: [box("Cleveland County", "OK", 0, 0, SQUARE_STEPS, SQUARE_STEPS)],
  waters: [box("Lake Thunderbird", "", 500, 300, 150, 150)],
  near,
};

describe("the name of a position", () => {
  it("is the town it lies in", () => {
    expect(nameOf(at(300, 300), square)).toBe("Norman, OK");
  });
  it("is the lake on the water, and the town on its shore", () => {
    expect(nameOf(at(575, 375), square)).toBe("Lake Thunderbird, OK");
    expect(nameOf(at(502, 375), square)).toBe("Norman, OK");
  });
  it("is still the town right at its edge", () => {
    expect(nameOf(at(705, 300), square)).toBe("Norman, OK");
  });
  it("is measured from the nearest town between towns, in the person's words", () => {
    const p = at(400, 1100);
    expect(nameOf(p, square)).toBe("12 mi N of Norman, OK");
    expect(nameOf(p, square, { metric: true })).toBe("19 km N of Norman, OK");
    expect(nameOf(at(0, 900), square, { metric: true, spanish: true })).toBe("16 km al NO de Norman, OK");
  });
  it("measures from a hamlet only when it is a good deal nearer", () => {
    expect(nameOf(at(1500, 1500), square)).toMatch(/of Etowah, OK$/);
    expect(nameOf(at(900, 900), square)).toMatch(/of Norman, OK$/);
  });
  it("stays in the state, unless the town across the line is much nearer", () => {
    const across = (y: number): NameSquare => ({ ...square, near: [near[0]!, ["Ardmore", "TX", at(400, y).lat, at(400, y).lon, 153, 1]] });
    expect(nameOf(at(400, 1200), across(1900))).toMatch(/of Norman, OK$/);
    expect(nameOf(at(400, 1200), across(1300))).toMatch(/of Ardmore, TX$/);
  });
  it("abroad is the town whose streets reach there, else measured too", () => {
    const abroad: NameSquare = { towns: [], counties: [], waters: [], near: [["Windsor", "ON", 42.317, -83.034, 160, 0], ["Detroit", "MI", 42.331, -83.046, 174, 1]] };
    expect(nameOf({ lat: 42.3, lon: -83.03 }, abroad)).toBe("Windsor, ON");
    expect(nameOf({ lat: 42.05, lon: -82.6 }, abroad)).toBe("29 mi SE of Windsor, ON");
  });
  it("far out at sea is the ocean", () => {
    const sea: NameSquare = { towns: [], counties: [], waters: [], near: [] };
    expect(nameOf({ lat: 35, lon: -45 }, sea)).toBe("Atlantic Ocean");
    expect(nameOf({ lat: 0, lon: -130 }, sea)).toBe("Pacific Ocean");
    expect(nameOf({ lat: -20, lon: 80 }, sea)).toBe("Indian Ocean");
  });
});

describe("the squares", () => {
  it("know their corner, also across the date line", () => {
    expect(cornerOf(squareOf(35.2, -97.4))).toEqual({ lat: 35, lon: -97.5 });
    expect(squareOf(10, 180)).toBe(squareOf(10, -180));
    expect(cornerOf(squareOf(90, 0)).lat).toBe(89.5);
  });
});

it("knows the town across a square's edge", () => {
  // The town begins right behind the eastern edge, and goes on.
  const beside: NameSquare = { ...square, waters: [], towns: [box("Tecumseh", "OK", SQUARE_STEPS + 3, 100, 47, 600)] };
  expect(nameOf(at(SQUARE_STEPS - 2, 300), beside)).toBe("Tecumseh, OK");
  expect(nameOf(at(SQUARE_STEPS - 60, 300), beside)).toMatch(/ of /);
});

it("a kilometre from an American city, across the river, is the city there", () => {
  const river: NameSquare = { towns: [box("Laredo", "TX", 1000, 1000, 500, 500)], counties: [box("Webb County", "TX", 0, 1000, SQUARE_STEPS, 1048)], waters: [], near: [["Laredo", "TX", at(1250, 1250).lat, at(1250, 1250).lon, 162, 1], ["Nuevo Laredo", "Mexico", at(1250, 900).lat, at(1250, 900).lon, 168, 0]] };
  expect(nameOf(at(1250, 980), river)).toBe("Nuevo Laredo, Mexico");
  expect(nameOf(at(1250, 1010), river)).toBe("Laredo, TX");
  expect(nameOf(at(1510, 1250), river)).toBe("Laredo, TX");
});

it("just outside a town abroad, right across from an American one, is measured from the town abroad", () => {
  const near: Town[] = [["St. Stephen", "NB", 45.18, -67.295, 109, 0], ["Calais", "ME", 45.189, -67.279, 105, 1]];
  expect(nameOf({ lat: 45.2, lon: -67.28 }, { towns: [], counties: [], waters: [], near })).toMatch(/St\. Stephen, NB$/);
  // Off Galveston no other country is near.
  expect(nameOf({ lat: 29, lon: -94.6 }, { towns: [], counties: [], waters: [], near: [["Galveston", "TX", 29.3, -94.8, 142, 1], ["Matamoros", "Mexico", 25.87, -97.5, 171, 0]] })).toMatch(/Galveston, TX$/);
});
