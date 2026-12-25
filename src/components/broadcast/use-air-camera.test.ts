import type { Map as MlMap } from "maplibre-gl";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { WeatherAlert } from "@/lib/api/types";
import { airFormat, type AirLayout } from "@/lib/broadcast/layout";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useAirCamera, useFurtherOut } from "./use-air-camera";
import { useSceneFlight } from "./use-scenes";

/** A map as far as the camera needs one. Its canvas has the size it last took from its box; a flight says where to, and at which size it began. */
function fakeMap() {
  const did: string[] = [];
  const box = { clientWidth: 1296, clientHeight: 729 };
  const canvas = { ...box };
  const heard: Record<string, Set<() => void>> = {};
  const on = (type: string, f: () => void) => void (heard[type] ??= new Set()).add(f);
  const off = (type: string, f: () => void) => void heard[type]?.delete(f);
  const only = new Set<() => void>();
  const fire = (type: string) =>
    [...(heard[type] ?? [])].forEach((f) => {
      if (only.delete(f)) off(type, f);
      f();
    });
  const land = () => {
    map.moving = false;
    fire("moveend");
  };
  const start = ({ zoom, duration }: { zoom: number; duration: number }) => {
    // A new flight ends the one before.
    if (map.moving) land();
    map.moving = duration > 0;
    did.push(`flight to ${zoom} at ${canvas.clientWidth}`);
  };
  const map = {
    zoom: 8,
    moving: false,
    on,
    off,
    once: (type: string, f: () => void) => (on(type, f), void only.add(f)),
    getContainer: () => box,
    getCanvas: () => canvas,
    getZoom: () => map.zoom,
    isMoving: () => map.moving,
    project: () => ({ x: 0, y: 0 }),
    resize: () => {
      Object.assign(canvas, box);
      did.push("resize");
      fire("resize");
    },
    easeTo: start,
    flyTo: start,
    jumpTo: ({ zoom }: { zoom: number }) => ((map.zoom = zoom), did.push(`zoom ${zoom}`)),
  };
  /** The window changes, and the map hears of it by itself. */
  const grow = (width: number, height: number) => {
    Object.assign(box, { clientWidth: width, clientHeight: height });
    map.resize();
  };
  return { map, ml: map as unknown as MlMap, box, did, land, grow };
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
  expect(did).toHaveLength(1);
  expect(did[0]).toMatch(/^flight to [\d.]+ at 1296$/);
  size = { width: 1000, height: 563 };
  Object.assign(box, { clientWidth: 1000, clientHeight: 563 });
  await show(Page);
  expect(did.slice(-2)).toEqual(["resize", expect.stringMatching(/ at 1000$/)]);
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

it("gets back to the place, and to a scene, when the map changes its size under way", async () => {
  // Back from a warning to the place.
  const home = fakeMap();
  const arrange = () => ({ free: { x: 72, y: 56, w: 1776, h: 485 } }) as AirLayout;
  let lead: WeatherAlert | null = { id: "w", geometry: { type: "Polygon", coordinates: [[[-97.85, 35.05], [-97, 35], [-97, 35.45], [-97.85, 35.05]]] } } as unknown as WeatherAlert;
  const Home = () => (useAirCamera({ map: home.ml, lead, place: { lat: 35.2, lon: -97.4 }, openingZoom: 7, size: { width: 1296, height: 729 }, format: airFormat(1296, 729), side: "bottom", arrange, active: true }), null);
  await show(Home);
  home.land();
  lead = null;
  await show(Home);
  expect(home.did.at(-1)).toBe("flight to 7 at 1296");
  home.grow(1000, 563);
  expect(home.did.at(-1)).toBe("flight to 7 at 1000");
  // Again, and then it's there: nothing flies any more.
  home.grow(900, 640);
  expect(home.did.at(-1)).toBe("flight to 7 at 900");
  home.land();
  home.grow(1296, 729);
  expect(home.did.at(-1)).toBe("resize");

  const { ml, did, grow } = fakeMap();
  const scenes = [{ id: "a", name: "A", lat: 35, lon: -97, zoom: 6 }, { id: "b", name: "B", lat: 36, lon: -98, zoom: 9 }];
  useBroadcastStore.setState({ scenes });
  let out = 0;
  const Scene = () => (useFurtherOut({ map: ml, out, leads: false }), useSceneFlight({ map: ml, out, tours: false, pictures: false }), null);
  await act(async () => useAirStore.setState({ scene: "a" }));
  await show(Scene);
  await act(async () => useAirStore.setState({ scene: "b" }));
  expect(did.at(-1)).toBe("flight to 9 at 1296");
  grow(900, 640);
  expect(did.at(-1)).toBe("flight to 9 at 900");
  // The preview: how much further out it is changes too, and the flight ends that much further out.
  out = -0.5;
  await show(Scene);
  expect(did.at(-1)).toBe("flight to 8.5 at 900");
  await act(async () => useAirStore.setState({ scene: null }));
});
