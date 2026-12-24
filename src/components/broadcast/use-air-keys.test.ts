import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_SESSION, useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { NEW_DESK_UI, PARTS, toggleDrawing, togglePart, useDeskUi, waitsFor } from "./desk-ui";
import { airKeys } from "./use-air-keys";

const does = { map: true, fullScreen: vi.fn(), saveScene: vi.fn(), exportVideo: vi.fn(), stepScan: vi.fn() };
const parts = () => useBroadcastStore.getState().parts;

beforeEach(() => {
  useAirStore.setState({ ...NEW_SESSION, since: 1000 });
  useDeskUi.setState(NEW_DESK_UI);
  useDrawStore.setState({ open: false });
  useBroadcastStore.setState({ scenes: [{ id: "a", name: "Norman", lat: 35, lon: -97, zoom: 8 }, { id: "b", name: "Tulsa", lat: 36, lon: -96, zoom: 8 }] });
  for (const { part } of PARTS) useBroadcastStore.getState().setPart(part, true);
});

describe("the keys of the controls", () => {
  it("never end the broadcast, whatever is pressed", () => {
    const keys = airKeys(does);
    for (const press of [...Object.values(keys), ...Object.values(keys)]) press();
    expect(useAirStore.getState().since).toBe(1000);
    expect(useDeskUi.getState().question).toBeNull();
  });

  it("have one job each", () => {
    const own = Object.keys(airKeys({ ...does, map: true })).length;
    // 7 parts, X 0 F M, H Space and the two arrows, PageDown PageUp T S D L E, and 1 to 9.
    expect(own).toBe(PARTS.length + 4 + 4 + 7 + 9);
    expect(new Set(PARTS.map((p) => p.key)).size).toBe(PARTS.length);
  });

  it("bring along what the storm's path can't be seen without", () => {
    const tracks = () => useAppStore.getState().radar.showTracks;
    const { p } = airKeys(does);
    useAppStore.getState().setRadar({ showTracks: false });
    useBroadcastStore.getState().setPart("lower", false);
    expect(waitsFor("path", parts(), tracks())).toBe("warning");
    // It's on and shows nothing: pressing it shows it.
    p!();
    expect([parts().path, parts().lower, tracks()]).toEqual([true, true, true]);
    expect(waitsFor("path", parts(), tracks())).toBeNull();
    p!();
    expect([parts().path, parts().lower, tracks()]).toEqual([false, true, true]);
    // Off, it waits for nothing.
    useAppStore.getState().setRadar({ showTracks: false });
    expect(waitsFor("path", parts(), tracks())).toBeNull();
    useAppStore.getState().setRadar({ showTracks: true });
  });

  it("don't bring the other warnings' outlines back with the storm's path", () => {
    const { setRadar } = useAppStore.getState();
    setRadar({ showWarnings: false, showTracks: false });
    useBroadcastStore.getState().setPart("path", false);
    airKeys(does).p!();
    expect(parts().path).toBe(true);
    expect(useAppStore.getState().radar).toMatchObject({ showTracks: true, showWarnings: false });
    setRadar({ showWarnings: true });
  });

  it("leave the radar map's own to the radar map", () => {
    const pro = airKeys({ map: false, fullScreen: does.fullScreen });
    for (const key of ["p", "g", "h", " ", "PageDown", "t", "s", "d", "l", "e", "1"]) expect(pro[key], key).toBeUndefined();
    expect(pro.w).toBeDefined();
  });

  it("step through the scenes and pick one by its number", () => {
    const keys = airKeys(does);
    keys["2"]!();
    expect(useAirStore.getState().scene).toBe("b");
    keys.PageDown!();
    expect(useAirStore.getState().scene).toBe("a");
    keys["7"]!();
    expect(useAirStore.getState().scene).toBe("a");
  });

  it("hold the picture and let it go on", () => {
    const { h } = airKeys(does);
    h!();
    expect(useAirStore.getState().held).toBe(true);
    expect(useAirStore.getState().heldSince).not.toBeNull();
    expect(useAirStore.getState().heldReplay).toBe(false);
    h!();
    expect(useAirStore.getState()).toMatchObject({ held: false, heldSince: null });
  });

  it("remember that the picture they hold is an old storm's, also after going back to live", () => {
    const { h } = airKeys(does);
    useAppStore.setState({ archiveAt: Date.parse("2019-05-17T22:40:00Z") });
    h!();
    useAppStore.setState({ archiveAt: null });
    expect(useAirStore.getState()).toMatchObject({ held: true, heldReplay: true });
    h!();
    expect(useAirStore.getState()).toMatchObject({ held: false, heldReplay: false });
  });
});

describe("switching parts of the picture", () => {
  it("brings everything back when one is picked while all are hidden", () => {
    togglePart("clock");
    expect(parts().clock).toBe(false);
    useAirStore.getState().setBare(true);
    togglePart("clock");
    expect(useAirStore.getState().bare).toBe(false);
    expect(parts().clock).toBe(true);
  });

  it("shows the drawings when someone starts to draw", () => {
    useBroadcastStore.getState().setPart("drawing", false);
    useAirStore.getState().setBare(true);
    toggleDrawing();
    expect(useDrawStore.getState().open).toBe(true);
    expect(parts().drawing).toBe(true);
    expect(useAirStore.getState().bare).toBe(false);
  });
});
