import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Map as MlMap } from "maplibre-gl";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { FlatCamera } from "@/lib/map/flat-camera";
import { useEarlyGestures } from "./use-early-gestures";

afterEach(() => void vi.unstubAllGlobals());

const size = { clientWidth: 390, clientHeight: 541 };
const START = { center: [-97.5, 35.5] as [number, number], zoom: 7, padding: { top: 0, right: 0, bottom: 0, left: 0 } };

/** The stage with the picture, and what lies in it: `press` and the like say how often the map's own code hears of it. */
async function stage() {
  const page = barePage();
  class El extends EventTarget {
    constructor(readonly isMap: boolean) {
      super();
    }
    closest = () => (this.isMap ? this : null);
    getBoundingClientRect = () => ({ left: 0, top: 0 });
  }
  vi.stubGlobal("Element", El);
  const outside = new EventTarget();
  Object.assign(window, { addEventListener: outside.addEventListener.bind(outside), removeEventListener: outside.removeEventListener.bind(outside) });
  const around = new EventTarget();
  const host = Object.assign(new El(false), { parentElement: around });
  const onTheMap = new El(true);
  const camera = new FlatCamera(size as HTMLElement, START);
  // The map as far as it matters here: it stands like a camera, and says who moved it.
  const at = new FlatCamera(size as HTMLElement, START);
  const by: unknown[] = [];
  const map = Object.assign(at, { jumpTo: ((jump) => (to: object, e: { originalEvent?: unknown }) => (by.push(e?.originalEvent), jump(to, e)))(at.jumpTo) }) as unknown as MlMap;
  const tapped: unknown[] = [];
  const root = createRoot(page);
  const ref = { current: host as unknown as HTMLElement };
  const Stage = ({ has, lies }: { has: "camera" | "map"; lies: boolean }) => {
    useEarlyGestures(ref, has === "camera" ? camera : null, has === "map" ? map : null, lies, (spot, heard) => tapped.push({ ...spot, heard }));
    return null;
  };
  const show = (has: "camera" | "map", lies = true) => act(async () => root.render(createElement(Stage, { has, lies })));
  const event = (to: EventTarget, type: string, target: El, x: number, y: number, pointerId = 1) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, pointerId, button: 0, isPrimary: pointerId === 1 });
    Object.defineProperty(e, "target", { value: target });
    const stopped = vi.spyOn(e, "stopPropagation");
    to.dispatchEvent(e);
    return stopped.mock.calls.length > 0;
  };
  const press = (on: "picture" | "map", x: number, y: number, pointerId = 1) => {
    const target = on === "map" ? onTheMap : host;
    event(around, "pointerdown", target, x, y, pointerId);
    return { mapHears: !event(around, "touchstart", target, x, y) };
  };
  const move = (x: number, y: number, pointerId = 1) => void event(outside, "pointermove", host, x, y, pointerId);
  const up = (x: number, y: number) => void event(outside, "pointerup", host, x, y);
  const where = (c: { project: FlatCamera["project"] }) => {
    const { x, y } = c.project(START.center);
    return [Math.round(x - 195), Math.round(y - 270.5)];
  };
  return { show, press, move, up, camera, map: at, where, by, tapped };
}

it("goes on with the map that takes the picture's place under a finger", async () => {
  const s = await stage();
  await s.show("camera");
  s.press("picture", 200, 300);
  s.move(180, 310);
  expect(s.where(s.camera)).toEqual([-20, 10]);
  await s.show("map");
  s.move(150, 320);
  expect(s.where(s.map)).toEqual([-30, 10]);
  // A person's: the page's own view doesn't come back over it.
  expect(s.by.every(Boolean)).toBe(true);
});

it("keeps a finger that came down on the picture, or on the map under it, once the map is made, and the map doesn't pull at it too", async () => {
  for (const on of ["picture", "map"] as const) {
    const s = await stage();
    await s.show("map");
    expect(s.press(on, 200, 300).mapHears).toBe(false);
    s.move(160, 330);
    // The picture has gone meanwhile.
    await s.show("map", false);
    s.move(150, 340);
    expect(s.where(s.map)).toEqual([-50, 40]);
    s.up(150, 340);
    expect(s.tapped).toEqual([]);
    // From now on the map has them.
    expect(s.press("map", 200, 300).mapHears).toBe(true);
    s.move(100, 300);
    expect(s.where(s.map)).toEqual([-50, 40]);
  }
});

it("takes a press that doesn't move for a tap", async () => {
  const s = await stage();
  await s.show("map");
  s.press("picture", 200, 300);
  s.move(203, 302);
  s.up(203, 302);
  expect(s.tapped).toEqual([{ x: 200, y: 300, heard: false }]);
});

it("answers a press held still from the picture on until long after it has gone, but none the map has", async () => {
  const s = await stage();
  await s.show("camera");
  s.press("picture", 200, 300);
  await s.show("map");
  await s.show("map", false);
  s.up(200, 300);
  expect(s.tapped).toEqual([{ x: 200, y: 300, heard: false }]);
  s.press("map", 100, 100);
  s.up(100, 100);
  expect(s.tapped).toHaveLength(1);
});

it("zooms with a second finger that comes down once the picture has gone, beside one from before", async () => {
  const s = await stage();
  await s.show("camera");
  s.press("picture", 150, 300);
  await s.show("map");
  await s.show("map", false);
  expect(s.press("map", 250, 300, 2).mapHears).toBe(false);
  s.move(350, 300, 2);
  expect(s.map.getZoom()).toBeCloseTo(8, 6);
});
