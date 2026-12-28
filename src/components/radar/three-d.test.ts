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

const button = vi.hoisted(() => ({ press: () => {}, label: "" }));
vi.mock("react/jsx-dev-runtime", async (real) => watch(await real()));
vi.mock("react/jsx-runtime", async (real) => watch(await real()));
/** Notes the button as it's drawn: this page has no real ones to press. */
function watch(runtime: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...runtime };
  for (const name of ["jsx", "jsxs", "jsxDEV"]) {
    const make = runtime[name] as ((...args: unknown[]) => unknown) | undefined;
    if (!make) continue;
    out[name] = (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
      if (type === "button" && props["aria-label"]) Object.assign(button, { press: props.onClick, label: props["aria-label"] });
      return make(type, props, ...rest);
    };
  }
  return out;
}

const map = { zoom: 15, pitch: 0, on: () => {}, off: () => {}, getZoom: () => map.zoom, getPitch: () => map.pitch, getBearing: () => 0, isMoving: () => false, easeTo: (to: { pitch?: number }) => void (map.pitch = to.pitch ?? map.pitch), getCanvasContainer: () => ({ addEventListener() {}, removeEventListener() {} }) };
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
  Object.assign(map, { zoom: 15, pitch: 0 });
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
