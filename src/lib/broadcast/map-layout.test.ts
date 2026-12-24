import { describe, expect, it } from "vitest";
import { mercatorY } from "../geo";
import { boxSide, leadView, placeTag, placeTowns, type Point, type Rect, type TownIn } from "./map-layout";

const W = 1920;
const H = 1080;
const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the warning's box", () => {
  const bottom: Rect = { x: 0, y: 553, w: 1484, h: 527 };
  const top: Rect = { x: 0, y: 0, w: 1484, h: 430 };
  it("stays at the bottom while the storm is above it", () => {
    expect(boxSide({ outline: box(800, 80, 500, 460), bottom, top })).toBe("bottom");
    expect(boxSide({ outline: [], bottom, top })).toBe("bottom");
  });
  it("moves to the top when the storm is low, and back once it's clear", () => {
    expect(boxSide({ outline: box(600, 640, 400, 360), bottom, top })).toBe("top");
    expect(boxSide({ outline: box(800, 80, 500, 460), bottom, top, before: "top" })).toBe("bottom");
  });
  it("doesn't jump for a corner, or when both places hide as much", () => {
    expect(boxSide({ outline: box(600, 480, 400, 90), bottom, top, before: "top" })).toBe("top");
    expect(boxSide({ outline: box(200, 20, 900, 1040), bottom, top })).toBe("bottom");
  });
});

describe("the view of the leading warning", () => {
  const area = { type: "Polygon" as const, coordinates: [[[-100.87, 40.01], [-100.99, 40.08], [-100.76, 40.33], [-100.54, 40.2], [-100.87, 40.01]] as [number, number][]] };
  const project = (v: NonNullable<ReturnType<typeof leadView>>, lon: number, lat: number): Point => {
    const px = 512 * 2 ** v.zoom;
    const y = (l: number) => 0.5 - mercatorY(l) / (2 * Math.PI);
    return [((lon - v.center.lon) / 360) * px + W / 2, (y(lat) - y(v.center.lat)) * px + H / 2];
  };
  it("shows all of it in the part the words leave free", () => {
    const free = { x: 96, y: 60, w: W - 192, h: 480 };
    const v = leadView({ area, points: [{ lat: 40.12, lon: -100.93 }], free, width: W, height: H })!;
    for (const [lon, lat] of area.coordinates[0]!) {
      const [x, y] = project(v, lon, lat);
      expect(x).toBeGreaterThanOrEqual(free.x - 1);
      expect(x).toBeLessThanOrEqual(free.x + free.w + 1);
      expect(y).toBeGreaterThanOrEqual(free.y - 1);
      expect(y).toBeLessThanOrEqual(free.y + free.h + 1);
    }
  });
  it("doesn't go too close to a small one or too far for a large one, and gives up without room", () => {
    const tiny = { type: "Polygon" as const, coordinates: [[[-100, 40], [-99.99, 40], [-99.99, 40.01], [-100, 40]] as [number, number][]] };
    const huge = { type: "Polygon" as const, coordinates: [[[-120, 25], [-80, 25], [-80, 49], [-120, 25]] as [number, number][]] };
    const free = { x: 0, y: 0, w: W, h: 500 };
    expect(leadView({ area: tiny, free, width: W, height: H })!.zoom).toBeCloseTo(9.6);
    expect(leadView({ area: huge, free, width: W, height: H })!.zoom).toBeCloseTo(5.5);
    expect(leadView({ area, free: { ...free, h: 20 }, width: W, height: H })).toBeNull();
  });
});

describe("the towns' names", () => {
  const measure = (text: string, font: number) => text.length * font * 0.55;
  const town = (name: string, x: number, y: number, o: Partial<TownIn> = {}): TownIn => ({ name, at: [x, y], main: false, size: 1, ...o });
  const words: Rect = { x: 0, y: 560, w: W, h: 520 };
  const place = (towns: TownIn[], o = {}) => placeTowns({ towns, width: W, height: H, taken: [words], measure, ...o });

  it("never touch each other or the picture's words", () => {
    const towns = Array.from({ length: 60 }, (_, i) => town(`Town number ${i}`, 40 + ((i * 197) % 1840), 30 + ((i * 83) % 900), { size: i % 3 }));
    const out = place(towns, { max: 99 });
    expect(out.length).toBeGreaterThan(8);
    for (const [i, a] of out.entries()) {
      expect(hits(a.box, words)).toBe(false);
      expect(a.box.x + a.box.w).toBeLessThan(W);
      for (const b of out.slice(i + 1)) expect(hits(a.box, b.box), `${a.name} and ${b.name}`).toBe(false);
    }
  });
  it("give the leading warning's own towns the room first", () => {
    const out = place([town("Omaha", 500, 200, { size: 0 }), town("Culbertson", 520, 205, { size: 2, main: true })]);
    expect(out.map((t) => t.name)).toEqual(["Culbertson"]);
  });
  it("keep off the warning's outline where another side is free", () => {
    // The line runs down just right of the town.
    const out = place([town("McCook", 600, 300, { main: true })], { outline: box(640, 100, 500, 400) });
    expect(out[0]!.side).toBe("left");
  });
  it("make room for each other, the large ones off the outline", () => {
    // Culbertson to the right would push McCook onto the line on its right.
    const out = placeTowns({ towns: [town("Culbertson", 880, 245, { main: true, size: -1 }), town("McCook", 1114, 287, { main: true })], width: W, height: H, taken: [], outline: [[966, 100], [1210, 287], [845, 565], [712, 460]], measure });
    expect(out.map((t) => [t.name, t.side])).toEqual([["Culbertson", "left"], ["McCook", "left"]]);
  });
});

describe("the estimate's tag", () => {
  const lead = box(800, 80, 500, 440);
  const words: Rect = { x: 0, y: 553, w: 1484, h: 527 };
  it("goes on empty map beside the warning, joined to the arrow", () => {
    const tag = placeTag({ from: [950, 380], to: [1050, 230], size: { w: 452, h: 104 }, width: W, height: H, taken: [words], outlines: [lead] })!;
    expect(hits(tag, words)).toBe(false);
    expect(hits(tag, { x: 800, y: 80, w: 500, h: 440 })).toBe(false);
    expect(tag.x + tag.w).toBeLessThanOrEqual(W);
    expect(tag.mid[0]).toBeCloseTo(995);
  });
  it("has a line that crosses no words on an upright picture, where there's little room beside them", () => {
    const beside: Rect = { x: 196, y: 1250, w: 347, h: 76 };
    const graphics: Rect = { x: 0, y: 0, w: 1080, h: 860 };
    const { hook, mid, ...tag } = placeTag({ from: [370, 1196], to: [464, 1056], size: { w: 488, h: 115 }, width: 1080, height: 1920, taken: [graphics, beside], outlines: [[[545, 920], [773, 1097], [431, 1351], [309, 1257]]] })!;
    expect(hits(tag, beside)).toBe(false);
    for (let k = 0; k <= 50; k++) {
      const p = { x: mid[0] + ((hook[0] - mid[0]) * k) / 50, y: mid[1] + ((hook[1] - mid[1]) * k) / 50, w: 0, h: 0 };
      expect(hits(p, beside), `${k}`).toBe(false);
    }
  });
  it("is left out when nothing is free", () => {
    expect(placeTag({ from: [950, 380], to: [1050, 230], size: { w: 452, h: 104 }, width: W, height: H, taken: [{ x: 0, y: 0, w: W, h: H }], outlines: [lead] })).toBeNull();
  });
});
