import { describe, expect, it } from "vitest";
import { nearestFrame, nextScene, sceneTown, zoomBy } from "./scenes";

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

  it("a view is named after the town in its middle, a larger one a little farther off first", () => {
    const at = (name: string, size: number, lat: number, lon: number) => ({ name, size, lat, lon });
    const center = { lat: 41, lon: -100.8 };
    expect(sceneTown([at("Hershey", 2, 41.05, -101), at("North Platte", 0, 41.13, -100.77), at("Omaha", 0, 41.26, -96)], center, 1.2)).toBe("North Platte");
    expect(sceneTown([at("Hershey", 2, 41.05, -101)], center, 1.2)).toBe("Hershey");
    expect(sceneTown([at("Omaha", 0, 41.26, -96)], center, 1.2)).toBeNull();
  });
});
