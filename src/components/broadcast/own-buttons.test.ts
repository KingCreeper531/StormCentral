import { describe, expect, it } from "vitest";
import { ownButtons } from "./own-buttons";

describe("the picture's own buttons", () => {
  it("are none while the controls are in another window", () => {
    expect(ownButtons({ linked: true, alone: false, fresh: false, used: false })).toEqual({ there: false, open: false, room: false });
  });
  it("don't come on air by themselves, or move the picture, when those controls are gone", () => {
    expect(ownButtons({ linked: true, alone: true, fresh: false, used: false })).toEqual({ there: true, open: false, room: false });
    // Someone clicked in the picture: from here on it's worked from there.
    expect(ownButtons({ linked: true, alone: true, fresh: false, used: true })).toEqual({ there: true, open: false, room: true });
  });
  it("are there from the start where someone goes on air in one window, and wait in one a streaming program opens", () => {
    expect(ownButtons({ linked: false, alone: true, fresh: true, used: false })).toEqual({ there: true, open: true, room: true });
    expect(ownButtons({ linked: false, alone: true, fresh: false, used: false })).toEqual({ there: true, open: false, room: true });
  });
});
