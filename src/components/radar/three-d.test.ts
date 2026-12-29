import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { stands, startPitch } from "@/lib/map/stands";
import { DEFAULT_MAP_STYLE, START_PITCH, tilts } from "@/lib/map/style";
import { useMapStyleStore } from "@/store/map-style-store";
import { inVisit, useVisit3d } from "@/store/visit-3d-store";
import { ThreeD } from "./three-d";

const button = vi.hoisted(() => ({ press: () => {}, label: "", pressed: undefined as boolean | undefined }));
vi.mock("react/jsx-dev-runtime", async (real) => watch(await real()));
vi.mock("react/jsx-runtime", async (real) => watch(await real()));
/** Notes the button as it's drawn: this page has no real ones to press. */
function watch(runtime: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...runtime };
  for (const name of ["jsx", "jsxs", "jsxDEV"]) {
    const make = runtime[name] as ((...args: unknown[]) => unknown) | undefined;
    if (!make) continue;
    out[name] = (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
      if (type === "button" && props["aria-label"]) Object.assign(button, { press: props.onClick, label: props["aria-label"], pressed: props["aria-pressed"] });
      return make(type, props, ...rest);
    };
  }
  return out;
}

const newMap = () => {
  const heard = new Map<string, Set<() => void>>();
  const map = {
    zoom: 15,
    pitch: 0,
    moving: false,
    on: (name: string, f: () => void) => void heard.set(name, (heard.get(name) ?? new Set()).add(f)),
    off: (name: string, f: () => void) => void heard.get(name)?.delete(f),
    fire: (name: string) => [...(heard.get(name) ?? [])].forEach((f) => f()),
    getZoom: () => map.zoom,
    getPitch: () => map.pitch,
    getBearing: () => 0,
    isMoving: () => map.moving,
    easeTo: (to: { pitch?: number }) => void (map.pitch = to.pitch ?? map.pitch),
    getCanvasContainer: () => ({ addEventListener() {}, removeEventListener() {} }),
  };
  return map;
};
let map = newMap();
/** The person zooms there, and lets go. `under` is looked at while the map still moves. */
const zoomTo = async (zoom: number, under = () => {}) => {
  await act(async () => {
    Object.assign(map, { zoom, moving: true });
    map.fire("zoom");
  });
  under();
  await act(async () => {
    map.moving = false;
    map.fire("moveend");
  });
};
let root: Root;
const draw = () => act(async () => root.render(createElement(ThreeD, { map: map as never, line: null, className: "" })));
const press = async () => {
  await act(async () => button.press());
  // The map tilts and lies flat by itself (map/layers/tilt-layer).
  map.pitch = useVisit3d.getState().on ? START_PITCH : 0;
  await draw();
};
const saved = () => useMapStyleStore.getState().style;

beforeEach(async () => {
  useVisit3d.setState({ on: false });
  useMapStyleStore.setState({ style: DEFAULT_MAP_STYLE });
  map = newMap();
  const page = barePage();
  vi.stubGlobal("localStorage", { getItem: () => "1", setItem: () => {} });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page);
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("changes this visit's view and none of the settings, so the next opening is flat", async () => {
  await press();
  expect(useVisit3d.getState().on).toBe(true);
  expect(tilts(inVisit(saved()))).toBe(true);
  expect(saved()).toEqual(DEFAULT_MAP_STYLE);
  expect(startPitch(null, stands(saved(), 6))).toBe(0);
});

it("takes back what it did with the second tap", async () => {
  await press();
  expect(button.label).toBe("Flat again, north up");
  await press();
  expect(useVisit3d.getState().on).toBe(false);
  expect(button.label).toBe("3D buildings");
});

it("never tilts the picture on air", async () => {
  await press();
  expect(tilts(airMapStyle(saved(), true))).toBe(false);
});

it("gives way to the settings: what they have in 3D is laid flat, not switched off", async () => {
  useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, buildings3d: true } });
  map.pitch = START_PITCH;
  await draw();
  await act(async () => button.press());
  expect(map.pitch).toBe(0);
  expect(saved().buildings3d).toBe(true);
});

it("remembers the tap from far away without 3D, and has the buildings stand up once the map is at rest close in", async () => {
  await zoomTo(6);
  expect([button.label, button.pressed]).toEqual(["3D view", false]);
  await act(async () => button.press());
  expect([button.label, button.pressed]).toEqual(["3D view", true]);
  expect(useVisit3d.getState().on).toBe(false);
  expect(map.pitch).toBe(0);
  expect(saved()).toEqual(DEFAULT_MAP_STYLE);
  await zoomTo(13.9);
  expect(useVisit3d.getState().on).toBe(false);
  await zoomTo(15, () => expect(useVisit3d.getState().on).toBe(false));
  expect(useVisit3d.getState().on).toBe(true);
  expect(button.pressed).toBeUndefined();
});

it("forgets it with the second tap", async () => {
  await zoomTo(6);
  await act(async () => button.press());
  await act(async () => button.press());
  expect(button.pressed).toBe(false);
  await zoomTo(15);
  expect(useVisit3d.getState().on).toBe(false);
});

it("still knows it when a warning took the button's place for a while, but not on a new map", async () => {
  await zoomTo(6);
  await act(async () => button.press());
  await act(async () => root.render(null));
  await draw();
  expect(button.pressed).toBe(true);
  map = Object.assign(newMap(), { zoom: 6 });
  await draw();
  expect(button.pressed).toBe(false);
});

it("is on from far away when the settings keep 3D, and a tap has it stay flat close in", async () => {
  await zoomTo(6);
  useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, buildings3d: true } });
  await draw();
  expect(button.pressed).toBe(true);
  await act(async () => button.press());
  expect(button.pressed).toBe(false);
  await zoomTo(15);
  expect(map.pitch).toBe(0);
  expect(button.label).toBe("Tilt the map");
  await zoomTo(6);
  await act(async () => button.press());
  await zoomTo(15);
  expect(map.pitch).toBe(START_PITCH);
  expect(saved().buildings3d).toBe(true);
});

it("lets go of it when the settings change", async () => {
  await zoomTo(6);
  await act(async () => button.press());
  for (const buildings3d of [true, false]) {
    await act(async () => useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, buildings3d } }));
  }
  await zoomTo(15);
  expect(useVisit3d.getState().on).toBe(false);
});
