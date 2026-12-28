import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { DEFAULT_MAP_STYLE, type MapStyle } from "@/lib/map/style";
import { useMapStyleStore } from "@/store/map-style-store";
import { BasemapStyle } from "./basemap-style";

// The files of everything in 3D don't come, as with a weak signal or right after an update.
const files = vi.hoisted(() => ({ come: false, asked: 0, again: [] as (() => void)[] }));
const file = vi.hoisted(() => (name: string) => () => {
  files.asked++;
  if (!files.come) throw new Error("Loading chunk 1 failed");
  return { [name]: () => name };
});
vi.mock("./layers/terrain-3d-layer", file("Terrain3dLayer"));
vi.mock("./layers/buildings-3d-layer", file("Buildings3dLayer"));
vi.mock("./layers/tilt-layer", file("TiltLayer"));
vi.mock("@/lib/until-there", async (real) => ({ ...(await real<object>()), askAgain: (f: () => void) => (files.again.push(f), () => {}) }));
const map = vi.hoisted(() => {
  const layers = new Set<string>();
  const nothing = () => {};
  const control = { enable: nothing, disable: nothing, isEnabled: () => true, enableRotation: nothing, disableRotation: nothing };
  return {
    layers,
    style: {},
    on: nothing,
    off: nothing,
    getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
    addLayer: ({ id }: { id: string }) => void layers.add(id),
    removeLayer: (id: string) => void layers.delete(id),
    getSource: nothing,
    addSource: nothing,
    removeSource: nothing,
    setPaintProperty: nothing,
    keyboard: control,
    touchZoomRotate: control,
    dragRotate: control,
    touchPitch: control,
    getMaxPitch: () => 60,
    setMaxPitch: nothing,
    getPitch: () => 50,
    setSky: nothing,
    easeTo: nothing,
    isMoving: () => false,
    getBearing: () => 0,
  };
});
const context = vi.hoisted(() => ({ baseLayers: [], dark: true, satellite: false, font: [] }));
vi.mock("./map-view", () => ({ mapAlive: () => true, SLOTS: { base: "slot-base" }, useMapContext: () => ({ ...context, map }) }));
vi.mock("./elevation-protocol", () => ({ DEM_SHADE: "dem", HILLSHADE: "terrain-shade", elevationSource: () => ({}) }));

let root: Root;
/** Something else on the page: gone when an error takes the page with it. */
let warning = false;
function Warning() {
  useEffect(() => {
    warning = true;
    return () => void (warning = false);
  }, []);
  return null;
}
const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const open = async (style: Partial<MapStyle>) => {
  useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, counties: { ...DEFAULT_MAP_STYLE.counties, show: "off" }, ...style } });
  await act(async () => root.render(createElement("div", null, createElement(Warning), createElement(BasemapStyle, { allow3d: true }))));
  await pass();
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  Object.assign(files, { come: false, asked: 0, again: [] });
  map.layers.clear();
  const page = barePage();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  (window as { matchMedia?: unknown }).matchMedia = () => ({ matches: true });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each<[string, Partial<MapStyle>]>([
  ["3D terrain", { terrain3d: true, hillshade: 0.5 }],
  ["3D buildings", { buildings3d: true }],
])("keeps the page and its warning when the file of %s doesn't come, and asks for it again", async (_, style) => {
  await open(style);
  // Its own, and the one that tilts the map.
  expect(files.asked).toBe(2);
  expect(warning).toBe(true);
  expect(files.again.length).toBeGreaterThan(0);
});

it("shades the flat map when the ground's file doesn't come", async () => {
  await open({ terrain3d: true, hillshade: 0.5 });
  expect(map.layers.has("terrain-shade")).toBe(false);
  await pass(5_000);
  expect(map.layers.has("terrain-shade")).toBe(true);
});
