import type { Map as MlMap } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILT_IN_MARKS } from "@/lib/map-mark-colors";
import { TvsControl, type TvsInput } from "./tvs-control";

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
