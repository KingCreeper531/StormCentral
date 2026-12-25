import type { Map as MlMap } from "maplibre-gl";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { WeatherAlert } from "@/lib/api/types";
import { airFormat, type AirLayout } from "@/lib/broadcast/layout";
import { useAirCamera, useFurtherOut } from "./use-air-camera";

/** A map as far as the camera needs one. Its canvas has the size it last took from its box. */
function fakeMap() {
  const did: string[] = [];
  const box = { clientWidth: 1296, clientHeight: 729 };
  const canvas = { ...box };
  const rest = new Set<() => void>();
  const map = {
    zoom: 8,
    moving: false,
    on: () => {},
    off: (_: string, f: () => void) => void rest.delete(f),
    once: (_: string, f: () => void) => void rest.add(f),
    getContainer: () => box,
    getCanvas: () => canvas,
    getZoom: () => map.zoom,
    isMoving: () => map.moving,
    project: () => ({ x: 0, y: 0 }),
    resize: () => (Object.assign(canvas, box), did.push("resize")),
    easeTo: () => did.push(`flight at ${canvas.clientWidth}`),
    jumpTo: ({ zoom }: { zoom: number }) => ((map.zoom = zoom), did.push(`zoom ${zoom}`)),
  };
  const land = () => {
    map.moving = false;
    const waiting = [...rest];
    rest.clear();
    for (const f of waiting) f();
  };
  return { map, ml: map as unknown as MlMap, box, did, land };
}

let root: Root;
beforeEach(() => {
  root = createRoot(barePage());
  Object.assign(window, { matchMedia: () => ({ matches: false }) });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
let drawn = 0;
/** The same page, drawn anew. */
const show = (Page: () => null) => act(async () => root.render(createElement(Page as (p: { n: number }) => null, { n: drawn++ })));

it("gives the map its box's new size before it sets out for the warning: it would end beside it", async () => {
  const { ml, box, did } = fakeMap();
  const lead = { id: "w", geometry: { type: "Polygon", coordinates: [[[-97.85, 35.05], [-97, 35], [-97, 35.45], [-97.85, 35.05]]] } } as unknown as WeatherAlert;
  const arrange = () => ({ free: { x: 72, y: 56, w: 1776, h: 485 } }) as AirLayout;
  const place = { lat: 35.2, lon: -97.4 };
  let size = { width: 1296, height: 729 };
  const Page = () => (useAirCamera({ map: ml, lead, place, openingZoom: 7, size, format: airFormat(size.width, size.height), side: "bottom", arrange, active: true }), null);
  await show(Page);
  expect(did).toEqual(["flight at 1296"]);
  size = { width: 1000, height: 563 };
  Object.assign(box, { clientWidth: 1000, clientHeight: 563 });
  await show(Page);
  expect(did.slice(-2)).toEqual(["resize", "flight at 1000"]);
});

it("steps out as the picture's window changes, but not from a warning's view, and never in the middle of a flight", async () => {
  const { map, ml, did, land } = fakeMap();
  let props = { out: 0, leads: false };
  const Page = () => (useFurtherOut({ map: ml, ...props }), null);
  const set = async (p: Partial<typeof props>) => {
    props = { ...props, ...p };
    await show(Page);
  };
  await set({});
  await set({ out: -0.5 });
  expect(did).toEqual(["zoom 7.5"]);
  // Under way: only at its end, and all of the steps since.
  map.moving = true;
  await set({ out: -1 });
  await set({ out: -1.5 });
  expect(did).toHaveLength(1);
  land();
  expect(did).toEqual(["zoom 7.5", "zoom 6.5"]);
  // A warning's view goes by the map's own size.
  await set({ leads: true });
  await set({ out: -0.5 });
  expect(did).toHaveLength(2);
  // And what it was then isn't made up for later.
  await set({ leads: false });
  await set({ out: 0 });
  expect(did.at(-1)).toBe("zoom 7");
});
