import { describe, expect, it } from "vitest";
import { COVERED_BELOW } from "./layout";
import type { Point, Rect } from "./map-layout";
import { TVS_SHAPE } from "../tvs-marks";
import { airMarks, townsToName, TVS_SCALE, type MarksInput } from "./marks";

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

describe("radar-detected rotation on air", () => {
  const WORDS = "Radar-detected rotation";
  type Rotation = NonNullable<MarksInput["rotations"]>[number];
  const rot = (id: string, lat: number, lon: number, more: Partial<Rotation> = {}): Rotation => ({ id, tvs: "TVS", lat, lon, headingDeg: 45, ...more });
  const from = { lat: 40.0, lon: -101.3 };
  const withRotations = (rotations: Rotation[], p: Partial<MarksInput> = {}) => airMarks(input({ rotations, rotationWords: WORDS, ...p }));
  const spot = (m: { lat: number; lon: number; off: readonly [number, number] | Point }): Point => [project(m)[0] + m.off[0], project(m)[1] + m.off[1]];
  /** The triangle's box in the picture, its two lines included. */
  const box = (m: Parameters<typeof spot>[0], k = 2.7): Rect => ({ x: spot(m)[0] - 14.3 * k, y: spot(m)[1] - 10.1 * k, w: 28.6 * k, h: 26.1 * k });
  const nameBox = (n: { text: string; main: boolean; lat: number; lon: number; off: readonly [number, number] | Point }): Rect => {
    const font = n.main ? 42 : 30;
    const w = measure(n.text, font) - 0.4 * n.text.length;
    const [x, y] = spot(n);
    return { x: x - w / 2, y: y - font * 0.55, w, h: font * 1.1 };
  };

  it("is a triangle where the radar found it, also with our arrow for the same storm", () => {
    const m = withRotations([rot("GLD-N1", from.lat, from.lon)], { estimate: { ...input().estimate!, cell: "GLD-N1" } });
    expect(m.rotations).toMatchObject([{ id: "GLD-N1", tvs: "TVS", ...from, off: [0, 0] }]);
    expect(m.estimate).not.toBeNull();
    // What it is stands beside it, clear of the tag, the arrow's end, the names and the picture's words.
    const label = m.rotations[0]!.label!;
    expect(label.lines).toEqual(["TVS", WORDS]);
    for (const r of [m.estimate!.tag, words, box(m.rotations[0]!), ...m.names.map(nameBox)]) expect(touch(label, r)).toBe(false);
    for (const n of m.names) expect(touch(nameBox(n), box(m.rotations[0]!)), n.text).toBe(false);
  });

  describe("on an upright picture", () => {
    // Culbertson, the storm southwest of it and the warnings around them, where the picture of May 17, 2019 has them.
    const at = (p: { lat: number; lon: number }): Point => [298.7 + (p.lon + 101) * 1026.7, 1365.4 - (p.lat - 40) * 1342];
    const storm = { lat: 40.1286, lon: -100.9303 };
    const warning: Point[] = [[432, 1352], [309, 1258], [545, 922], [771, 1097], [432, 1352]];
    const others: Point[][] = [
      [[514, 1245], [360, 1365], [258, 1258], [371, 1070], [514, 1245]],
      [[545, 1218], [422, 1365], [73, 1258], [309, 895], [545, 895], [545, 1218]],
    ];
    const around = [...towns, { name: "Stratton", size: 2, lat: 40.1482, lon: -101.2268 }, { name: "Herndon", size: 2, lat: 39.9097, lon: -100.7851 }, { name: "Danbury", size: 2, lat: 40.0404, lon: -100.4054 }, { name: "Indianola", size: 1, lat: 40.2343, lon: -100.4171 }];
    /** Letters about as wide as the app's own. Other apps cover the picture's lower part. */
    const letters = (text: string, size: number) => [...text].reduce((w, c) => w + (/[A-Z]/.test(c) ? 0.68 : /\d/.test(c) ? 0.6 : /[ :,.-]/.test(c) ? 0.28 : 0.54), 0) * size;
    const upright: Partial<MarksInput> = { W: 1080, H: 1920, floor: 1920 * (1 - COVERED_BELOW), taken: [{ x: 0, y: 0, w: 1080, h: 904 }, { x: 56, y: 874, w: 456, h: 25 }], project: at, outline: warning, others, towns: around, scale: 1.08, measure: letters, estimate: { ...input().estimate!, from: storm, cell: "GLD-N1" } };
    /** How much of the line to the estimate's box runs through a box, in points along it. */
    const through = (r: Rect, { mid, hook }: { mid: Point; hook: Point }) => Array.from({ length: 51 }, (_, k) => k).filter((k) => touch(r, { x: mid[0] + ((hook[0] - mid[0]) * k) / 50, y: mid[1] + ((hook[1] - mid[1]) * k) / 50, w: 0, h: 0 }));
    /** The longer line of a triangle's words, and the short one beside which the map is free. */
    const words2 = (l: NonNullable<ReturnType<typeof airMarks>["rotations"][number]["label"]>): Rect[] => {
      const short = letters(l.lines[0]!, 36) * 1.08;
      const x = l.x + (l.align === "left" ? 0 : l.align === "right" ? l.w - short : (l.w - short) / 2);
      return l.lines.length > 1 ? [{ x: l.x, y: l.y + l.h * 0.6, w: l.w, h: l.h * 0.4 }, { x, y: l.y, w: short, h: l.h * 0.55 }] : [l];
    };

    it("leaves the line to our estimate's box a short way past its words", () => {
      const m = withRotations([rot("GLD-N1", storm.lat, storm.lon)], upright);
      const label = m.rotations[0]!.label!;
      expect(label.lines).toEqual(["TVS", WORDS]);
      const { tag } = m.estimate!;
      // Past the longer line, and through the free map beside the short one: to the box's near end or its middle.
      expect(through(words2(label)[0]!, tag)).toEqual([]);
      expect(Math.abs(tag.hook[0] - tag.mid[0])).toBeLessThan(tag.w * 0.75);
    });

    it.each([undefined, "5:32 PM"])("keeps that line off every triangle and its words, with several around the storm (scan %s)", (scan) => {
      const all = [rot("GLD-N1", storm.lat, storm.lon, { scan }), rot("LNX-B2", 40.145, -100.965, { tvs: "ETVS", scan }), rot("UEX-C3", 40.1, -100.9, { scan }), rot("GLD-Q9", 40.2, -100.8, { scan }), rot("GLD-R1", 40.02, -101.12, { tvs: "ETVS", scan })];
      const m = withRotations(all, upright);
      expect(m.rotations.length).toBeGreaterThan(2);
      // Room for the words is never made by leaving out the estimate.
      expect(m.estimate).not.toBeNull();
      // One of them says the whole thing: the arrow's storm's, or else the nearest with room for it.
      expect(m.rotations.filter((r) => r.label?.lines.length === 2)).toHaveLength(1);
      for (const r of m.rotations) for (const [n, box] of (r.label ? words2(r.label) : []).entries()) expect(through(box, m.estimate!.tag), `${r.id} line ${n}`).toEqual([]);
      for (const r of m.rotations.filter((x) => x.id !== "GLD-N1")) expect(through({ x: at(r)[0] + r.off[0] - 25, y: at(r)[1] + r.off[1] - 20, w: 50, h: 40 }, m.estimate!.tag), r.id).toEqual([]);
    });
  });

  it("is large enough for a small video, and grows with the picture's own scale", () => {
    // 1920 wide shown 480 wide: the triangle is still over 13 pixels.
    expect((TVS_SCALE * TVS_SHAPE.w) / 4).toBeGreaterThan(13);
    const at = [rot("a", 40.05, -101)];
    const upright = withRotations(at, { scale: 1.08, estimate: null }).rotations[0]!;
    expect(upright.label!.h).toBeGreaterThan(withRotations(at, { estimate: null }).rotations[0]!.label!.h);
  });

  it("isn't drawn over the picture's words, nor half under them", () => {
    expect(withRotations([rot("under", 39.2, -101.5), rot("out", 45, -101)]).rotations).toEqual([]);
    const [m] = withRotations([rot("edge", 39.37, -101.9)], { estimate: null }).rotations;
    expect(m!.off).not.toEqual([0, 0]);
    expect(touch(box(m!), words)).toBe(false);
    const upright: Rect = { x: 0, y: 0, w: 1920, h: 500 };
    const [n] = withRotations([rot("below", 40.08, -101)], { estimate: null, taken: [upright] }).rotations;
    expect(touch(box(n!), upright)).toBe(false);
  });

  it("leaves the town it's over its dot and its name", () => {
    for (const over of [place, { lat: 40.25, lon: -100.86 }, { lat: 40.2, lon: -100.62 }]) {
      const m = withRotations([rot("GLD-Q9", over.lat, over.lon)], { estimate: null });
      const large = m.names.filter((n) => n.main);
      expect(large.map((n) => n.text)).toEqual(["Culbertson", "McCook"]);
      const b = box(m.rotations[0]!);
      for (const n of large) {
        expect(touch(nameBox(n), b), n.text).toBe(false);
        const [x, y] = project(n);
        const tip = [b.x + b.w / 2, b.y + b.h] as const;
        expect(Math.hypot(tip[0] - x, tip[1] - y), n.text).toBeGreaterThan(8);
      }
    }
  });

  it("doesn't cover the head of our arrow to a town with a rotation of its own", () => {
    const m = withRotations([rot("GLD-N1", from.lat, from.lon), rot("GLD-Q9", place.lat, place.lon)], { estimate: { ...input().estimate!, cell: "GLD-N1" } });
    expect(m.rotations).toHaveLength(2);
    const { tip, end } = m.estimate!;
    const b = box(m.rotations.find((r) => r.id === "GLD-Q9")!);
    for (const [x, y] of [tip, end]) expect(x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h * 0.6).toBe(false);
  });

  it("says when the radar scanned it, for a loop or a video that goes back further, or only what it is where that has no room", () => {
    const at = [rot("GLD-N1", from.lat, from.lon, { scan: "5:32 PM" })];
    expect(withRotations(at, { estimate: null }).rotations[0]!.label!.lines).toEqual(["TVS 5:32 PM", WORDS]);
    const [x, y] = project(from);
    // Room for "TVS" to its left, and for nothing more on any side.
    const around: Rect[] = [{ x: x + 45, y: 0, w: 900, h: 1080 }, { x: 0, y: 0, w: x - 140, h: 1080 }, { x: 0, y: 0, w: 1920, h: y - 60 }, { x: 0, y: y + 70, w: 1920, h: 900 }];
    expect(withRotations(at, { estimate: null, taken: around, towns: [], place: null }).rotations[0]!.label!.lines).toEqual(["TVS"]);
  });

  it("shows several of one storm as one triangle, without a number viewers would take for that many tornadoes, and says TVS or ETVS at each", () => {
    const m = withRotations([rot("GLD-N1", 40, -101.3), rot("LNX-B2", 40.02, -101.28, { tvs: "ETVS" }), rot("GLD-Q8", 40.35, -101.7, { tvs: "ETVS" })], { estimate: null });
    expect(m.rotations.map((r) => [r.tvs, r.label?.lines[0]])).toEqual([["TVS", "TVS"], ["ETVS", "ETVS"]]);
    expect(JSON.stringify(m.rotations)).not.toMatch(/count|"\d+\+?"/);
    // Only one says the whole thing.
    expect(m.rotations.filter((r) => r.label!.lines.length === 2)).toHaveLength(1);
  });

  it("isn't there when it's switched off or there's none", () => {
    expect(withRotations([]).rotations).toEqual([]);
    expect(airMarks(input()).rotations).toEqual([]);
  });
});
