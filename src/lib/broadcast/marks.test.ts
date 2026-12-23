import { describe, expect, it } from "vitest";
import type { Point, Rect } from "./map-layout";
import { airMarks, townsToName, type MarksInput } from "./marks";

/** One degree is 400 of the picture's pixels, with 40 N, 101 W at its middle. */
const project = (p: { lat: number; lon: number }): Point => [960 + (p.lon + 101) * 400, 540 - (p.lat - 40) * 400];
const measure = (text: string, size: number) => text.length * size * 0.55;
const area = { type: "Polygon" as const, coordinates: [[[-101.5, 39.6], [-100.5, 39.6], [-100.5, 40.4], [-101.5, 40.4], [-101.5, 39.6]]] };
const outline = area.coordinates[0]!.map(([lon, lat]) => project({ lat: lat!, lon: lon! }));
const place = { name: "Culbertson", lat: 40.23, lon: -100.84 };
const towns = [
  { name: "Culbertson", size: 2, lat: 40.2292, lon: -100.8382 },
  { name: "McCook", size: 1, lat: 40.2, lon: -100.62 },
  { name: "Trenton", size: 2, lat: 40.17, lon: -101.01 },
  { name: "Wauneta", size: 2, lat: 40.41, lon: -101.37 },
  { name: "Goodland", size: 1, lat: 39.35, lon: -101.71 },
];
const words: Rect = { x: 0, y: 800, w: 1500, h: 280 };
const input = (p: Partial<MarksInput> = {}): MarksInput => ({
  W: 1920,
  H: 1080,
  taken: [words],
  floor: 1080,
  area,
  outline,
  others: [],
  place,
  towns,
  named: ["CULBERTSON", "McCook"],
  small: true,
  estimate: { from: { lat: 40.0, lon: -101.3 }, to: place, texts: ["Storm near Culbertson", "about 5:48 PM, our estimate"] },
  scale: 1,
  project,
  measure,
  ...p,
});
const touch = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the towns on air", () => {
  it("are large for the place and the warning's own, small for the rest", () => {
    const large = (p: Partial<MarksInput>) => townsToName(input(p)).filter((t) => t.main).map((t) => t.name);
    expect(large({})).toEqual(["Culbertson", "McCook"]);
    expect(townsToName(input()).filter((t) => t.name === "Culbertson")).toHaveLength(1);
    // The same name in another state isn't the warning's town.
    expect(large({ towns: [{ name: "McCook", size: 1, lat: 42.6, lon: -97.4 }] })).toEqual(["Culbertson"]);
    expect(large({ place: null, area: null })).toEqual([]);
    expect(townsToName(input({ small: false })).map((t) => t.name)).toEqual(["Culbertson", "McCook"]);
  });
  it("names the place where the map has no town of that name", () => {
    expect(townsToName(input({ towns: [] }))).toMatchObject([{ name: "Culbertson", main: true, lat: 40.23 }]);
  });
  it("keep off the picture's words, the estimate and what an app covers", () => {
    const m = airMarks(input({ floor: 700 }));
    expect(m.names.map((n) => n.text)).toContain("Culbertson");
    for (const n of m.names) {
      const at = project(n);
      const font = n.main ? 42 : 30;
      const w = measure(n.text, font) - 0.4 * n.text.length;
      const box = { x: at[0] + n.off[0] - w / 2, y: at[1] + n.off[1] - font * 0.55, w, h: font * 1.1 };
      expect(touch(box, words), n.text).toBe(false);
      expect(touch(box, m.estimate!.tag), n.text).toBe(false);
      expect(box.y + box.h, n.text).toBeLessThanOrEqual(700);
    }
  });
});

describe("our estimate", () => {
  it("points at the town, stops before its dot, and has its tag outside the warning", () => {
    const { estimate } = airMarks(input());
    const to = project(place);
    expect(Math.hypot(estimate!.tip[0] - to[0], estimate!.tip[1] - to[1])).toBeCloseTo(22);
    expect(estimate!.angle).toBeGreaterThan(0);
    expect(estimate!.angle).toBeLessThan(90);
    expect(estimate!.tag.w).toBeGreaterThan(measure("about 5:48 PM, our estimate", 30));
    expect(touch(estimate!.tag, words)).toBe(false);
    expect(touch(estimate!.tag, { x: outline[0]![0], y: outline[2]![1], w: 400, h: 320 })).toBe(false);
  });
  it("is left out when the storm or the town isn't in the picture, or they're one spot", () => {
    const none = (p: Partial<NonNullable<MarksInput["estimate"]>>) => airMarks(input({ estimate: { ...input().estimate!, ...p } })).estimate;
    expect(none({ from: { lat: 38, lon: -101 } })).toBeNull();
    expect(none({ from: { lat: 39.2, lon: -101 } })).toBeNull();
    expect(none({ from: { lat: 40.2, lon: -100.85 } })).toBeNull();
    expect(airMarks(input({ estimate: null })).estimate).toBeNull();
  });
});
