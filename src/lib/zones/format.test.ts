import { describe, expect, it } from "vitest";
import { geometryContains } from "../geo";
import { degreesOf, outlineOf, reader, readShapes, type Shapes, shapesOf, writer, writeShapes } from "./format";

/**
 *  Three squares side by side, the middle one with an island in it, and a zone that is the first two together:
 *    0 ─ 1 ─ 2 ─ 3   (steps of 10)
 */
const lines: Shapes["lines"] = [
  [[10, 0], [0, 0], [0, 10], [10, 10]], // around the first, on the outside
  [[10, 0], [10, 10]], // first | middle
  [[10, 10], [20, 10]],
  [[20, 10], [20, 0]], // middle | last
  [[20, 0], [10, 0]],
  [[20, 10], [30, 10], [30, 0], [20, 0]], // around the last
  [[14, 4], [14, 6], [16, 6], [16, 4], [14, 4]], // the island's shore
];
const fwd = (n: number) => 2 * n;
const back = (n: number) => 2 * n + 1;
const shapes: Shapes = {
  scale: 10,
  lines,
  cells: [
    { ids: [0], edge: [fwd(0), back(1)] },
    { ids: [1], edge: [fwd(1), fwd(2), fwd(3), fwd(4), back(6)] },
    { ids: [2], edge: [fwd(5), back(3)] },
    { ids: [3], edge: [fwd(6)] },
  ],
  zones: new Map([[4, [0]], [5, [1]], [6, [2]], [7, [0, 1]], [9, [3]]]),
};
const at = (x: number, y: number) => ({ lon: x / 10, lat: y / 10 });
const through = (s: Shapes) => {
  const w = writer();
  writeShapes(w, s);
  return readShapes(reader(Uint8Array.from(w.bytes)));
};
const plain = (s: Shapes) => ({ ...s, cells: s.cells.map((c) => ({ ids: [...c.ids], edge: [...c.edge].sort((a, b) => a - b) })), zones: [...s.zones] });

describe("shapes of zones", () => {
  it("come back as they were written", () => {
    expect(plain(through(shapes))).toEqual(plain(shapes));
    const many: Shapes = { ...shapes, cells: shapes.cells.map((c, i) => ({ ...c, ids: i ? [i + 3] : [0, 1, 2, 900, 901] })) };
    expect(plain(through(many))).toEqual(plain(many));
  });

  it("keep a line that two cells go along in one direction, as rounding can leave it", () => {
    const odd: Shapes = { ...shapes, cells: [...shapes.cells, { ids: [8], edge: [fwd(1), back(1), fwd(2)] }] };
    expect(plain(through(odd))).toEqual(plain(odd));
  });

  it("fail when cut off, instead of leaving something out", () => {
    const w = writer();
    writeShapes(w, shapes);
    for (let n = 0; n < w.bytes.length; n++) expect(() => readShapes(reader(Uint8Array.from(w.bytes.slice(0, n)))), `${n} bytes`).toThrow();
  });

  it("have an outline without the borders inside, and with the holes", () => {
    const two = outlineOf(shapes, [0, 1])!;
    expect(two).toMatchObject({ type: "Polygon" });
    expect(two.coordinates).toHaveLength(2);
    for (const [x, y, inside] of [[5, 5, true], [10.01, 5, true], [15, 5, false], [15, 8, true], [25, 5, false]] as const) expect(geometryContains(two, at(x, y)), `${x} ${y}`).toBe(inside);
    // With its island there's no hole, and two apart are two.
    expect(outlineOf(shapes, [0, 1, 3])!.coordinates).toHaveLength(1);
    expect(outlineOf(shapes, [0, 2])).toMatchObject({ type: "MultiPolygon" });
  });

  it("lose only borders that nobody tells apart", () => {
    const all = shapesOf(shapes, [7, 9]);
    // The first two squares are one cell now, of both numbers.
    expect(all.cells.map((c) => c.ids)).toEqual([[0, 1], [3]]);
    for (const z of [7, 9]) {
      const [a, b] = [outlineOf(shapes, shapes.zones.get(z)!)!, outlineOf(all, all.zones.get(z)!)!];
      for (let x = 0.5; x < 30; x++) for (let y = 0.5; y < 10; y++) expect(geometryContains(b, at(x, y)), `${z}: ${x} ${y}`).toBe(geometryContains(a, at(x, y)));
    }
    // Another alert somewhere names the middle one alone: then it stays by itself.
    expect(shapesOf(shapes, [7, 9], new Set([5])).cells.map((c) => c.ids)).toEqual([[0], [1], [3]]);
    expect(plain(through(all))).toEqual(plain(all));
  });

  it("hold each point once, however many outlines it's in", () => {
    // Of an alert for one zone, of another for the zone beside it, of both together, and the border between them.
    const outlines = [[0], [1], [0, 1], [0]].map((cells) => outlineOf(shapes, cells)!.coordinates.flat() as number[][]);
    const all = [...outlines.flat(), ...degreesOf(shapes, 1)];
    const objects = new Set(all);
    expect(all.length).toBeGreaterThan(20);
    // A line's own ends are the only ones that are there again: each of the seven lines has its points once.
    expect(objects.size).toBeLessThanOrEqual(shapes.lines.reduce((n, l) => n + l.length, 0));
    expect(outlines[3]!.every((p, i) => p === outlines[0]![i])).toBe(true);
  });
});
