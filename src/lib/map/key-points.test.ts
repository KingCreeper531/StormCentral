import { describe, expect, it } from "vitest";
import { drawBack, drawEnter, measureBack, measureEnter, openPoint, type DrawPoint, type Ends } from "./key-points";

const norman = { lat: 35.22, lon: -97.44 };
const moore = { lat: 35.34, lon: -97.49 };
const tulsa = { lat: 36.15, lon: -95.99 };
const none: Ends = { a: null, b: null };

describe("measuring with the keyboard", () => {
  it("sets the start, then the end, then starts over", () => {
    const one = measureEnter(none, norman)!;
    expect(one).toEqual({ a: norman, b: null });
    const two = measureEnter(one, moore)!;
    expect(two).toEqual({ a: norman, b: moore });
    expect(measureEnter(two, tulsa)).toEqual({ a: tulsa, b: null });
  });
  it("doesn't end where it starts", () => expect(measureEnter({ a: norman, b: null }, { ...norman })).toBeNull());
  it("takes the points back, the last one first", () => {
    const back = measureBack({ a: norman, b: moore })!;
    expect(back).toEqual({ ends: { a: norman, b: null }, n: 2 });
    expect(measureBack(back.ends)).toEqual({ ends: none, n: 1 });
    expect(measureBack(none)).toBeNull();
  });
});

describe("drawing with the keyboard", () => {
  const line: DrawPoint[] = [{ at: norman }, { at: moore, id: "s1" }];

  it.each(["line", "arrow", "circle"] as const)("makes a %s from two points, and the next one starts anew", (tool) => {
    expect(drawEnter(tool, [], norman)).toEqual({ does: "start" });
    expect(drawEnter(tool, line.slice(0, 1), moore)).toEqual({ does: "shape", from: norman });
    expect(drawEnter(tool, line.slice(0, 1), norman)).toBeNull();
    expect(openPoint(tool, line)).toBeUndefined();
    expect(drawEnter(tool, line, moore)).toEqual({ does: "start" });
  });
  it("goes on with the pen until Enter comes twice in one place", () => {
    expect(drawEnter("pen", line, tulsa)).toEqual({ does: "shape", from: moore });
    expect(drawEnter("pen", line, { ...moore })).toEqual({ does: "finish" });
    // One point isn't a line yet.
    expect(drawEnter("pen", line.slice(0, 1), norman)).toBeNull();
  });
  it("opens the field for text, and does nothing while the tool moves the map", () => {
    expect(drawEnter("text", [], norman)).toEqual({ does: "text" });
    expect(drawEnter(null, [], norman)).toBeNull();
  });
  it("takes back a point with the shape that ended there, but nothing drawn since", () => {
    const back = drawBack(line, "s1")!;
    expect(back).toEqual({ points: [{ at: norman }], shape: true });
    expect(drawBack(back.points, undefined)).toEqual({ points: [], shape: false });
    expect(drawBack([], "s1")).toBeNull();
    expect(drawBack(line, "s2")).toBeNull();
  });
});
