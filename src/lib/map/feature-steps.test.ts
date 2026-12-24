import type { Feature } from "geojson";
import { describe, expect, it } from "vitest";
import { nextStep, type Step } from "./feature-steps";

/** A square of 1° at (x, y), with `n` points. */
const area = (id: string, x: number, y = 0, n = 5, color = "red"): Feature => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [[...Array.from({ length: n - 1 }, (_, i) => [x + (i % 2), y + (i % 3) / 2]), [x, y]]] },
  properties: { id, color },
});
const ids = (s: Step) => s.add.map((f) => f.properties!.id);
const HERE = [0, -1, 10, 5] as const;

/** Goes on until nothing is left, and hands back the steps. */
function all(has: Map<string, Feature>, want: Feature[], points: number) {
  const steps: Step[] = [];
  do steps.push(nextStep(has, want, "id", { inView: HERE, points }));
  while (steps.at(-1)!.more);
  return steps;
}

describe("nextStep", () => {
  it("hands over everything in view at once, then the rest in helpings, the most dangerous first", () => {
    const want = [area("advisory far", 50), area("watch here", 3, 0, 40), area("tornado far", 60), area("tornado here", 5, 0, 40)];
    const steps = all(new Map(), want, 5);
    expect(steps.map(ids)).toEqual([["watch here", "tornado here"], ["tornado far"], ["advisory far"]]);
  });

  it("leaves nothing out, whatever changes between two helpings", () => {
    const has = new Map<string, Feature>();
    const first = Array.from({ length: 40 }, (_, i) => area(`a${i}`, 20 + i));
    nextStep(has, first, "id", { inView: HERE, points: 30 });
    // Some are over, one is new, one has another shape.
    const then = [...first.slice(5, 39), area("a39", 70), area("new", 4)];
    all(has, then, 30);
    expect(has.size).toBe(then.length);
    for (const f of then) expect(has.get(f.properties!.id)).toBe(f);
  });

  it("afterwards hands over only what is new, changed or over", () => {
    const [a, b, c] = [area("a", 1), area("b", 30), area("c", 40)];
    const has = new Map<string, Feature>();
    all(has, [a, b, c], 1000);
    // The same list worked out again.
    expect(nextStep(has, [a, { ...b, properties: { ...b.properties } }, c], "id", { inView: HERE, points: 5 })).toEqual({ remove: [], add: [], more: false });
    const cancelled = { ...c, properties: { ...c.properties, color: "grey" } };
    expect(nextStep(has, [b, cancelled], "id", { inView: HERE, points: 5 })).toEqual({ remove: ["a"], add: [cancelled], more: false });
  });

  it("keeps the more important one of two with one id, once", () => {
    const has = new Map<string, Feature>();
    const top = area("x", 2);
    expect(nextStep(has, [area("x", 1), top], "id", { inView: HERE, points: 5 }).add).toEqual([top]);
  });
});
