import { describe, expect, it } from "vitest";
import { nearestFrame, nextScene, zoomBy } from "./scenes";

describe("scenes", () => {
  it("go round, from the first when none is on air", () => {
    const ids = ["a", "b", "c"];
    expect(nextScene(ids, null, 1)).toBe("a");
    expect(nextScene(ids, null, -1)).toBe("c");
    expect(nextScene(ids, "a", 1)).toBe("b");
    expect(nextScene(ids, "c", 1)).toBe("a");
    expect(nextScene(ids, "a", -1)).toBe("c");
    // One that was deleted meanwhile.
    expect(nextScene(ids, "gone", 1)).toBe("a");
    expect(nextScene([], "a", 1)).toBeNull();
  });

  it("the preview shows the scan the picture shows, or the closest it has", () => {
    const frames = [{ time: 100 }, { time: 400 }, { time: 700 }];
    expect(nearestFrame(frames, 400)).toBe(1);
    expect(nearestFrame(frames, 600)).toBe(2);
    expect(nearestFrame([], 5)).toBe(-1);
  });

  it("a preview half as wide zooms out by one, to show the same", () => {
    expect(zoomBy(0.5, 1)).toBe(-1);
    expect(zoomBy(1, 1)).toBe(0);
    expect(zoomBy(0, 1)).toBe(0);
  });
});
