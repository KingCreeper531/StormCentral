import { describe, expect, it } from "vitest";
import { afterTap, triedToTilt } from "./three-d";

describe("the 3D button", () => {
  it("has the buildings stand up where they can be seen, then lays the map flat, then tilts it again", () => {
    expect(afterTap({ on: false, flat: true, terrain: false, near: true, waits: false })).toBe("buildings");
    expect(afterTap({ on: true, flat: false, terrain: false, near: true, waits: false })).toBe("flatten");
    expect(afterTap({ on: true, flat: true, terrain: false, near: true, waits: false })).toBe("tilt");
  });
  it("remembers the tap from far away and takes it back with the next, and tilts mountains from anywhere", () => {
    for (const on of [true, false]) {
      expect(afterTap({ on, flat: true, terrain: false, near: false, waits: false })).toBe("wait");
      expect(afterTap({ on, flat: true, terrain: false, near: false, waits: true })).toBe("forget");
    }
    expect(afterTap({ on: true, flat: true, terrain: true, near: false, waits: true })).toBe("tilt");
  });
  it("always lays a tilted map flat", () => {
    for (const terrain of [true, false]) for (const near of [true, false]) expect(afterTap({ on: true, flat: false, terrain, near, waits: false })).toBe("flatten");
  });
});

describe("two fingers", () => {
  const from = [[100, 300], [200, 300]] as const;
  it("that go up side by side want to tilt", () => {
    expect(triedToTilt(from, [[102, 260], [201, 258]])).toBe(true);
    expect(triedToTilt(from, [[100, 340], [200, 335]])).toBe(true);
  });
  it("that pinch, turn, push sideways or hardly move don't", () => {
    expect(triedToTilt(from, [[60, 300], [240, 300]])).toBe(false);
    expect(triedToTilt(from, [[100, 260], [200, 340]])).toBe(false);
    expect(triedToTilt(from, [[160, 270], [260, 270]])).toBe(false);
    expect(triedToTilt(from, [[100, 290], [200, 290]])).toBe(false);
  });
});
