import type { Map as MlMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoadsWhereNoFreeway } from "./far-roads";

vi.mock("../map-context", () => ({ mapAlive: () => true }));

function open(view: { zoom: number; freeways: number; loaded?: boolean; /** Only at the edge of the view. */ grazing?: boolean }) {
  const now = { loaded: true, grazing: false, ...view };
  const heard = new Map<string, (e: unknown) => void>();
  const drawn: Record<string, unknown> = {};
  const map = {
    on: (type: string, f: (e: unknown) => void) => heard.set(type, f),
    off: (type: string) => heard.delete(type),
    getLayer: () => ({}),
    getZoom: () => now.zoom,
    isMoving: () => false,
    isSourceLoaded: () => now.loaded,
    getContainer: () => ({ clientWidth: 400, clientHeight: 800 }),
    queryRenderedFeatures: ([[x]]: [[number, number]]) => Array.from({ length: now.grazing && x > 0 ? 0 : now.freeways }, () => ({})),
    setPaintProperty: (id: string, _: string, value: unknown) => (drawn[id] = value),
  };
  const stop = mainRoadsWhereNoFreeway(map as unknown as MlMap, "map", "dark");
  return { heard, stop, shown: () => Array.isArray(drawn["street-far-line"]) && Array.isArray(drawn["street-far-edge"]), to: (next: Partial<typeof now>) => (Object.assign(now, next), heard.get("moveend")!({})), came: () => ((now.loaded = true), heard.get("sourcedata")!({ sourceId: "map", isSourceLoaded: true })) };
}

describe("mainRoadsWhereNoFreeway", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("shows them from zoom 8 to 11.5 where there's no freeway in view, and takes them back when there is one", () => {
    const { shown, to } = open({ zoom: 9, freeways: 0 });
    vi.advanceTimersByTime(1000);
    expect(shown()).toBe(true);
    to({ freeways: 2 });
    expect(shown()).toBe(false);
    for (const [zoom, there] of [[7.9, false], [8, true], [11.4, true], [11.5, false]] as const) {
      to({ zoom, freeways: 0 });
      vi.advanceTimersByTime(1000);
      expect(shown(), `zoom ${zoom}`).toBe(there);
    }
  });

  it("comes only after a second without a freeway, however often the map moves in it, and goes at once", () => {
    const { shown, to } = open({ zoom: 9, freeways: 1 });
    for (let i = 0; i < 4; i++) {
      to({ freeways: 0 });
      vi.advanceTimersByTime(600);
      expect(shown()).toBe(false);
      to({ freeways: 1 });
    }
    to({ freeways: 0 });
    vi.advanceTimersByTime(600);
    to({ freeways: 0 });
    vi.advanceTimersByTime(400);
    expect(shown()).toBe(true);
    to({ freeways: 1 });
    expect(shown()).toBe(false);
  });

  it("stays while a freeway only grazes the view, but doesn't come then", () => {
    const { shown, to } = open({ zoom: 9, freeways: 1, grazing: true });
    vi.advanceTimersByTime(3000);
    expect(shown()).toBe(false);
    to({ freeways: 0 });
    vi.advanceTimersByTime(1000);
    to({ freeways: 1 });
    expect(shown()).toBe(true);
    to({ grazing: false });
    expect(shown()).toBe(false);
  });

  it("waits for tiles on their way: one of them may have a freeway", () => {
    const map = open({ zoom: 9, freeways: 0, loaded: false });
    expect(map.shown()).toBe(false);
    map.came();
    vi.advanceTimersByTime(1000);
    expect(map.shown()).toBe(true);
  });

  it("listens no more once stopped", () => {
    const { heard, stop, shown } = open({ zoom: 9, freeways: 0 });
    stop();
    vi.advanceTimersByTime(5000);
    expect(shown()).toBe(false);
    expect(heard.size).toBe(0);
  });
});
