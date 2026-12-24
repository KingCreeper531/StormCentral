import { describe, expect, it } from "vitest";
import { isTall, newPictureBounds, savedPicture } from "./picture.mjs";

const FULL_HD = { x: 0, y: 0, width: 1920, height: 1040 };

describe("Broadcast mode's picture in a window of its own", () => {
  it("opens in the picture's shape, as large as fits, in the middle of the monitor", () => {
    const wide = newPictureBounds(false, { x: 1920, y: 0, width: 2560, height: 1400 });
    expect(wide).toEqual({ x: 1920 + 320, y: 160, width: 1920, height: 1080 });
    const small = newPictureBounds(false, FULL_HD);
    expect(small.width / small.height).toBeCloseTo(16 / 9, 2);
    expect(small.height).toBeLessThan(1040);
    const tall = newPictureBounds(true, FULL_HD);
    expect(tall.width / tall.height).toBeCloseTo(9 / 16, 2);
    expect(tall.height).toBeLessThan(1040);
    expect(tall.x + tall.width / 2).toBeCloseTo(960, -1);
  });

  it("knows a vertical one by the size the page asks for", () => {
    expect(isTall("popup,width=503,height=894")).toBe(true);
    expect(isTall("popup,width=1632,height=918")).toBe(false);
    expect(isTall("")).toBe(false);
  });

  it("comes back where it was, but not in the shape of the other kind", () => {
    const was = { bounds: { x: 10, y: 20, width: 1600, height: 930 }, maximized: false };
    expect(savedPicture(was, false)).toEqual(was);
    // Switched to vertical while it was open: the next wide one starts fresh.
    expect(savedPicture({ ...was, bounds: { x: 10, y: 20, width: 520, height: 930 } }, false)).toBeNull();
    // Nothing saved yet: only a size to start from.
    expect(savedPicture({ bounds: { width: 1440, height: 900 }, maximized: false }, false)).toBeNull();
  });
});
