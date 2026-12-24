import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n/core";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { DEFAULT_RADAR, normalizeRadar } from "@/store/app-store";
import { clearOwnMap, setOwnMap, useOwnMap } from "@/store/own-map-store";
import { joinedStatus, ownMapCaption, ownMapReading } from "./own-map";

const NOW = 1_747_453_800_000;
const MIN = 60_000;

describe("our own radar map's switch", () => {
  it("is off until someone switches it on", () => {
    expect(DEFAULT_RADAR.ownMap).toBe(false);
    expect(normalizeRadar({ ...DEFAULT_RADAR, ownMap: undefined as never }).ownMap).toBe(false);
    expect(normalizeRadar({ ...DEFAULT_RADAR, ownMap: "yes" as never }).ownMap).toBe(false);
    expect(normalizeRadar({ ...DEFAULT_RADAR, ownMap: true }).ownMap).toBe(true);
  });
});

describe("what the loop waits for", () => {
  const pictures = { ready: [true, true, false], failed: [], loaded: 2, total: 3 } as unknown as BufferStatus;
  it("is both maps' part of a frame", () => {
    const s = joinedStatus(pictures, [false, true, true]);
    expect(s.ready).toEqual([false, true, false]);
    expect(s.loaded).toBe(1);
  });
  it("is NOAA's alone while ours isn't up, or while the two talk about different frames", () => {
    expect(joinedStatus(pictures, null)).toBe(pictures);
    expect(joinedStatus(pictures, [true, true])).toBe(pictures);
  });
});

describe("whose map it says it is", () => {
  const t = translator("en");
  it("is ours only while ours is shown, with the ages of its scans", () => {
    const shown = (times: number[], moved = false) => ownMapCaption({ state: "shown", times, moved }, NOW, t);
    expect(shown([NOW - 2 * MIN, NOW - 7 * MIN])).toBe("Our map (Experiment), 2 to 7 min old");
    expect(shown([NOW - 3 * MIN])).toBe("Our map (Experiment), 3 min old");
    expect(shown([NOW - 2 * MIN, NOW - 7 * MIN], true)).toBe("Our map (Experiment), moved to now. Scans 2 to 7 min old");
    expect(shown([])).toBeNull();
    for (const state of ["old", "far", "loading", "missing", "west"] as const) expect(ownMapCaption({ state, times: [NOW], moved: true }, NOW, t)).toBeNull();
  });
  it("calls echo that was moved an estimate, and says from when and how far", () => {
    const say = (dbz: number | null, moved: number, min: number) => Object.values(ownMapReading({ dbz, moved, radar: "KJKL", time: NOW - min * MIN }, NOW, (km) => `${km} km`, t)).join(". ");
    expect(say(42.4, 5, 3)).toBe("42 dBZ, estimate. KJKL scanned 3 min ago, moved 5 km since then.");
    expect(say(42.4, 5, 8)).toBe("42 dBZ, estimate. KJKL scanned 8 min ago, moved 5 km since then. Storms may have changed.");
    // As good as where the radar saw it.
    expect(say(42.4, 0.5, 1)).toBe("42 dBZ. KJKL scanned 1 min ago.");
    expect(say(null, 5, 3)).toBe("Nothing here. KJKL scanned 3 min ago.");
  });
});

describe("the state for the words around the map", () => {
  it("tells only what changed", () => {
    clearOwnMap();
    let told = 0;
    const stop = useOwnMap.subscribe(() => told++);
    setOwnMap({ state: "shown", times: [1, 2] });
    setOwnMap({ state: "shown", times: [1, 2] });
    setOwnMap({ reading: { dbz: 40, radar: "KJKL", time: 1, moved: 0 } });
    setOwnMap({ reading: { dbz: 40, radar: "KJKL", time: 1, moved: 0.1 } });
    setOwnMap({ reading: "noaa" });
    expect(told).toBe(3);
    setOwnMap({ reading: null });
    expect(useOwnMap.getState()).toMatchObject({ state: "shown", times: [1, 2], reading: null });
    stop();
    clearOwnMap();
  });
});
