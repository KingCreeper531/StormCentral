import { describe, expect, it } from "vitest";
import { mergeChanges, sameJson } from "./merge";

describe("mergeChanges", () => {
  it("keeps what each side changed, setting by setting", () => {
    const base = { categories: { heat: true, wind: true }, level: "warnings" };
    const mine = { categories: { heat: false, wind: true }, level: "warnings" };
    const theirs = { categories: { heat: true, wind: false }, level: "all" };
    expect(mergeChanges(base, mine, theirs, "mine")).toEqual({ categories: { heat: false, wind: false }, level: "all" });
  });

  it("asks who wins only when both changed the same thing", () => {
    expect(mergeChanges({ a: 1, b: 1 }, { a: 2, b: 2 }, { a: 3, b: 1 }, "mine")).toEqual({ a: 2, b: 2 });
    expect(mergeChanges({ a: 1, b: 1 }, { a: 2, b: 2 }, { a: 3, b: 1 }, "theirs")).toEqual({ a: 3, b: 2 });
  });

  it("adds, changes and removes list entries by their id", () => {
    const [x, y, z, w] = ["x", "y", "z", "w"].map((id) => ({ id, on: true }));
    expect(mergeChanges([x, y], [x, y, z], [x, y, w], "mine")).toEqual([x, y, w, z]);
    expect(mergeChanges([x, y], [y], [x, { ...y, on: false }], "mine")).toEqual([{ ...y, on: false }]);
    expect(mergeChanges([x, y], [], [x, y, z], "mine")).toEqual([z]);
    expect(mergeChanges(undefined, [x], [y], "mine")).toEqual([y, x]);
    // Moved on one side, added to on the other.
    expect(mergeChanges([x, y], [y, x], [x, y, z], "mine")).toEqual([y, x, z]);
  });

  it("takes a removed field as a change, and other lists whole", () => {
    expect(mergeChanges({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 2 }, "mine")).toEqual({ b: 2 });
    expect(mergeChanges({ l: [1, 2] }, { l: [2, 1] }, { l: [1, 2, 3] }, "mine")).toEqual({ l: [2, 1] });
  });

  it("doesn't mind the order of fields", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2, d: null }] }, { b: [1, { d: null, c: 2 }], a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameJson([], {})).toBe(false);
  });
});
