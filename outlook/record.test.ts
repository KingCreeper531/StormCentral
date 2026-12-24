import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { groups, outline } from "../src/lib/auto-outlook/areas";
import { COLS, ROWS } from "../src/lib/auto-outlook/grid";
import type { AutoOutlook } from "../src/lib/auto-outlook/types";
import { fileFor, formulaName, packChances, packSquares, toKeep, unpackChances, unpackSquares } from "./record";

const block = (at: number, n: number) => Array.from({ length: n * n }, (_, i) => at + (i % n) + Math.floor(i / n) * COLS);
const layer = (of: (s: number) => number) => Float32Array.from({ length: COLS * ROWS }, (_, s) => of(s));

describe("what is kept for the record", () => {
  it("gives every square back, whatever the shape", () => {
    const ragged = block(80 * COLS + 120, 30).filter((s) => (s * 7919) % 5 !== 0);
    for (const squares of [[], [0], [COLS * ROWS - 1], block(0, 3), ragged, [...ragged].reverse()]) expect(unpackSquares(packSquares(squares))).toEqual([...squares].sort((a, b) => a - b));
    expect(() => unpackSquares("x")).toThrow("can't be read");
  });

  it("gives chances back to within a hundredth", () => {
    const chances = Array.from({ length: 101 }, (_, i) => i / 100);
    unpackChances(packChances(chances)).forEach((c, i) => expect(Math.abs(c - chances[i]!)).toBeLessThan(0.0085));
  });

  it("keeps the areas that went out with their own squares, and the simple rule's", () => {
    const chance = layer((s) => (s % 100) / 100);
    // In the order they grew, not sorted: each chance has to stay with its square.
    const squares = [block(80 * COLS + 120, 20), block(20 * COLS + 40, 7)].map((b) => groups((s) => new Set(b).has(s))[0]!);
    const area = (own: number[]) => ({ ring: outline(own), chance: { any: 0.7, tornado: 0.1, hail: 0.2, wind: 0.6 }, balloon: null });
    const outlook = { v: 1, run: "2026-12-24T15:00:00.000Z", made: "2026-12-24T16:10:00.000Z", areas: squares.map(area) } as unknown as AutoOutlook;
    const kept = JSON.parse(JSON.stringify(toKeep(outlook, { squares, chance: { any: chance, tornado: chance, hail: chance, wind: chance }, simple: [squares[1]!] }, "1-abc")));
    kept.areas.forEach((a: { squares: string; chances: string }, i: number) => {
      const own = unpackSquares(a.squares);
      expect(own).toEqual([...squares[i]!].sort((x, y) => x - y));
      unpackChances(a.chances).forEach((c, k) => expect(Math.abs(c - chance[own[k]!]!)).toBeLessThan(0.0085));
    });
    expect(unpackSquares(kept.simple[0])).toHaveLength(49);
    expect(kept).toMatchObject({ v: 1, run: outlook.run, formula: "1-abc" });
    // An area that wasn't published isn't counted.
    expect(toKeep({ ...outlook, areas: outlook.areas.slice(0, 1) }, { squares, chance: { any: chance, tornado: chance, hail: chance, wind: chance }, simple: [] }, "x").areas).toHaveLength(1);
    // A silent one is kept as well.
    expect(toKeep({ ...outlook, areas: [] }, { squares: [], chance: { any: chance, tornado: chance, hail: chance, wind: chance }, simple: [] }, "x")).toMatchObject({ areas: [], simple: [] });
  });

  it("puts a run in its day from 12 to 12 UTC, over New Year too", () => {
    expect(fileFor("2026-12-24T12:00:00.000Z")).toBe("outlooks/2026-12-24/2026-12-24T12.json");
    expect(fileFor("2026-12-24T11:00:00.000Z")).toBe("outlooks/2026-12-23/2026-12-24T11.json");
    expect(fileFor("2026-12-24T11:00:00.000Z", true)).toBe("outlooks/2026-12-23/2026-12-24T11.missing.json");
    expect(fileFor("2027-01-01T03:00:00.000Z")).toBe("outlooks/2026-12-31/2027-01-01T03.json");
  });

  it("names the formula by its files", () => {
    const files = ["formula.json", "climate.bin.gz", "states.bin.gz"].map((f) => readFileSync(`outlook/data/${f}`));
    expect(formulaName(...files)).toMatch(/^1-[0-9a-f]{10}$/);
    expect(formulaName(...files)).not.toBe(formulaName(...files.slice(0, 2)));
  });
});
