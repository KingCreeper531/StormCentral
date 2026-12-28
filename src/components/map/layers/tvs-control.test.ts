import type { Map as MlMap } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILT_IN_MARKS } from "@/lib/map-mark-colors";
import { ensureTvs, paintTvs, TVS_BOX, tvsIcon } from "./mark-images";
import { TvsControl, type TvsInput } from "./tvs-control";
import { tvsMarkLayers } from "./tvs-style";
import { TVS_PALE, TVS_PINK, TVS_SMALL } from "@/lib/tvs-shape";

const input: TvsInput = { detections: [], marks: [], place: null, selectedId: null, colors: BUILT_IN_MARKS, look: "light" };

afterEach(() => vi.unstubAllGlobals());

describe("the rotation triangles' drawing", () => {
  it("isn't put off by new data that keeps coming, and starts over when the map comes to rest", () => {
    const frames: number[] = [];
    const cancelled: number[] = [];
    vi.stubGlobal("document", {});
    vi.stubGlobal("requestAnimationFrame", () => frames.push(0));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => id && cancelled.push(id));
    const on = new Map<string, () => void>();
    const map = { addSource: vi.fn(), addLayer: vi.fn(), on: (type: string, f: () => void) => on.set(type, f) };
    const control = new TvsControl(map as unknown as MlMap);
    for (let i = 0; i < 5; i++) control.update({ ...input });
    expect(frames).toHaveLength(1);
    expect(cancelled).toEqual([]);
    // Only then the place's name, which they keep off, has its spot.
    on.get("moveend")!();
    expect(cancelled).toEqual([1]);
    expect(frames).toHaveLength(2);
  });
});

describe("a small triangle", () => {
  const spot = { tvs: "TVS", count: "", side: 0 } as const;
  /** What a drawing does: how large, and what it fills. */
  const drawing = (small: boolean, kind: "TVS" | "ETVS" = "TVS", scale = 1) => {
    const did: unknown[] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (_, name) => (...args: unknown[]) => void (name === "scale" && did.push(args[0])),
      set: (_, name, value) => (name === "fillStyle" && did.push(value), true),
    });
    paintTvs(g as unknown as CanvasRenderingContext2D, kind, BUILT_IN_MARKS, scale, small);
    return did;
  };

  it("is smaller and paler, and still filled", () => {
    expect(drawing(false)).toEqual([1, TVS_PINK]);
    expect(drawing(true)).toEqual([TVS_SMALL, TVS_PALE]);
    expect(TVS_PALE).not.toBe(BUILT_IN_MARKS.ink);
    expect(drawing(false, "TVS", 2.7)).toEqual([2.7, TVS_PINK]);
  });

  it("has a picture of its own, as large as the other's, so it's as easy to tap", () => {
    const sizes = new Map<string, number>();
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, name) => (name === "getImageData" ? (_x: number, _y: number, width: number) => ({ width }) : () => {}), set: () => true }) }), documentElement: {}, fonts: undefined });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    const map = { hasImage: () => false, addImage: (id: string, data: { width: number }, o: { pixelRatio: number }) => sizes.set(id, data.width / o.pixelRatio) };
    ensureTvs(map as unknown as MlMap, [spot, { ...spot, small: true }], "light", BUILT_IN_MARKS);
    expect(tvsIcon({ ...spot, small: true })).not.toBe(tvsIcon(spot));
    expect([sizes.get(tvsIcon(spot)), sizes.get(tvsIcon({ ...spot, small: true }))]).toEqual([TVS_BOX.one, TVS_BOX.one]);
  });

  it("is never left out: the layer has no zoom, no filter and lets others lie over each other", () => {
    const layer = tvsMarkLayers().at(-1)! as { minzoom?: number; maxzoom?: number; filter?: unknown; layout: Record<string, unknown> };
    expect([layer.minzoom, layer.maxzoom, layer.filter]).toEqual([undefined, undefined, undefined]);
    expect(layer.layout["icon-allow-overlap"]).toBe(true);
  });
});
