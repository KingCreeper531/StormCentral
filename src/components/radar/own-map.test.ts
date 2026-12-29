import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n/core";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { DEFAULT_RADAR, normalizeRadar } from "@/store/app-store";
import type { RadarFrame } from "@/lib/radar/frames";
import { calledBy, clearOwnMap, frameOnScreen, isUp, setOwnMap, useOwnMap, type OwnMapState } from "@/store/own-map-store";
import { frameSays } from "./loop-export";
import { joinedStatus } from "./own-map";
import { ownMapCaption } from "./own-map-line";
import { ownMapReading } from "./own-map-line";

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
  const says = (state: OwnMapState, ago: number[], clock = 0, moved = false) => ownMapCaption({ state, times: ago.map((m) => NOW - m * MIN), clock, moved }, NOW - clock, t);
  it("is ours only while ours is shown, with the ages of its scans", () => {
    expect(says("shown", [2, 7])).toBe("Our map (Experiment), 2 to 7 min old");
    expect(says("shown", [3])).toBe("Our map (Experiment), 3 min old");
    expect(says("shown", [2, 7], 0, true)).toBe("Our map (Experiment), moved to now. Scans 2 to 7 min old");
    expect(says("shown", [])).toBeNull();
    for (const state of ["old", "far", "loading", "missing", "west", "summer", "partly", "little", "slow"] as const) expect(says(state, [0])).toBeNull();
  });
  it("calls echo that was moved an estimate, and says from when and how far", () => {
    const say = (dbz: number | null, moved: number, min: number) => Object.values(ownMapReading({ dbz, moved, radar: "KJKL", time: NOW - min * MIN }, NOW, (km) => `${km} km`, t)).join(". ");
    expect(say(42.4, 5, 3)).toBe("42\u00a0dBZ, estimate. KJKL scanned 3 min ago, moved 5 km since then.");
    expect(say(42.4, 5, 8)).toBe("42\u00a0dBZ, estimate. KJKL scanned 8 min ago, moved 5 km since then. Storms may have changed.");
    // As good as where the radar saw it.
    expect(say(42.4, 0.5, 1)).toBe("42\u00a0dBZ. KJKL scanned 1 min ago.");
    expect(say(null, 5, 3)).toBe("Nothing here. KJKL scanned 3 min ago.");
    // Nobody knows the time.
    expect(say(42.4, 5, -4)).toBe("42\u00a0dBZ, estimate. KJKL.");
  });
  it("gives the right ages on a device whose clock is wrong, and none when it can't know", () => {
    for (const clock of [12, 5, -7, -60]) expect(says("shown", [9, 11], clock * MIN)).toBe("Our map (Experiment), 9 to 11 min old");
    // A clock that's slow, and nobody said so.
    expect(ownMapCaption({ state: "shown", times: [NOW + 3 * MIN], clock: 0, moved: false }, NOW, t)).toBe("Our map (Experiment)");
  });
  it("goes by how much of the screen is ours, without going back and forth", () => {
    expect(calledBy(0, "shown")).toBe("little");
    expect(calledBy(0.2, "shown")).toBe("partly");
    expect(calledBy(0.36, "shown")).toBe("shown");
    expect(calledBy(0.36, "partly")).toBe("partly");
    expect(calledBy(0.5, "partly")).toBe("shown");
    expect((["shown", "partly", "little", "old", "saving"] as const).filter(isUp)).toEqual(["shown", "partly", "little"]);
  });
});

describe("a frame's own words", () => {
  const t = translator("en");
  const frame = (over: Partial<RadarFrame> = {}) => ({ id: "f", time: NOW, forecast: false, ...over }) as RadarFrame;
  const product = { site: null, family: "reflectivity" } as unknown as Parameters<typeof frameSays>[1];
  const says = (f: RadarFrame) => frameSays(f, product, t);

  it("name the map that's in it, frame by frame", () => {
    const noaa = says(frame()).title;
    expect(noaa).toMatch(/^NEXRAD mosaic, /);
    setOwnMap({ state: "shown", times: [NOW - MIN, NOW + 2 * MIN], frame: NOW });
    expect(says(frame())).toMatchObject({ title: "Our own radar map (Experiment)", time: NOW + 2 * MIN });
    expect(says(frame()).credit).toContain("NOAA");
    // The next hour's are made from NOAA's map.
    expect(says(frame({ time: NOW + 10 * MIN, forecast: true }))).toMatchObject({ title: noaa, time: NOW + 10 * MIN });
    setOwnMap({ state: "partly" });
    expect(says(frame())).toMatchObject({ title: "NOAA's map, partly our own (Experiment)", time: NOW });
    for (const state of ["past", "saving", "old", "little"] as const) {
      setOwnMap({ state });
      expect(says(frame())).toEqual({ title: noaa, time: NOW });
    }
    clearOwnMap();
  });
  it("give the time of our scans on the frame that shows them, and on no other", () => {
    const own = { state: "shown", frame: NOW, times: [NOW + MIN, NOW + 3 * MIN] } as const;
    expect(frameOnScreen(frame(), own).time).toBe(NOW + 3 * MIN);
    // Older than NOAA's map too: an old scan never gets the map's newer time.
    expect(frameOnScreen(frame(), { ...own, times: [NOW - 4 * MIN, NOW - 2 * MIN] }).time).toBe(NOW - 2 * MIN);
    // For a moment the next frame is on while the state is still the last one's.
    expect(frameOnScreen(frame({ time: NOW - 5 * MIN }), own).time).toBe(NOW - 5 * MIN);
    expect(frameOnScreen(frame(), { ...own, state: "partly" }).time).toBe(NOW);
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
