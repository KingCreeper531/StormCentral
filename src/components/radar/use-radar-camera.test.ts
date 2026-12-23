import { describe, expect, it } from "vitest";
import { clampPadding, worthMoving } from "./use-radar-camera";

describe("the radar camera's padding", () => {
  const on = (top: number, right = 102) => ({ top, right, bottom: 12, left: 16 });

  it("stays where it is while a card grows or shrinks by a line of text", () => {
    // The radar's caption: two lines for a scan, one for an estimate, every round of the loop.
    expect(worthMoving(on(168), on(162))).toBe(false);
    expect(worthMoving(on(162), on(168))).toBe(false);
  });

  it("follows what really covers the map, and small steps that add up", () => {
    expect(worthMoving(on(168), on(16))).toBe(true);
    expect(worthMoving(on(168), on(168, 494))).toBe(true);
    // The map keeps the padding it was given, so a second line counts with the first.
    expect(worthMoving(on(168), on(168 + 18))).toBe(false);
    expect(worthMoving(on(168), on(168 + 36))).toBe(true);
    // A map that hasn't been told of any yet.
    expect(worthMoving({}, on(168))).toBe(true);
  });

  it("leaves a third of the map to frame things in", () => {
    expect(clampPadding({ top: 300, right: 0, bottom: 300, left: 0 }, 800, 600)).toEqual({ top: 195, right: 0, bottom: 195, left: 0 });
  });
});
