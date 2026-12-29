import type { Map as MlMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("maplibre-gl", () => ({ addProtocol: vi.fn() }));
import { PICTURE_RETRY_MS, SatellitePool, type SatelliteShown } from "./satellite-layer";

const SLOT = 600_000;
const A = Date.UTC(2026, 11, 28, 20, 20);
const B = A + SLOT;
/** The loop's time a picture is shown at: 20 minutes after its own. */
const when = (slot: number) => slot + 2 * SLOT;

/** What of MapLibre the pool needs; `busy` sources are still loading. */
function fakeMap() {
  const sources = new Set<string>();
  const layers = new Map<string, number>();
  const busy = new Set<string>();
  const on = new Map<string, Set<(e: object) => void>>();
  const map = {
    style: {},
    getStyle: () => ({}),
    addSource: vi.fn((id: string) => (sources.add(id), busy.add(id))),
    removeSource: (id: string) => sources.delete(id),
    getSource: (id: string) => sources.has(id) || undefined,
    addLayer: ({ id }: { id: string }) => layers.set(id, 0),
    removeLayer: (id: string) => layers.delete(id),
    getLayer: (id: string) => layers.has(id) || undefined,
    setPaintProperty: (id: string, _: string, v: number) => layers.set(id, v),
    isSourceLoaded: (id: string) => !busy.has(id),
    on: (type: string, f: (e: object) => void) => on.set(type, (on.get(type) ?? new Set()).add(f)),
    off: (type: string, f: (e: object) => void) => on.get(type)?.delete(f),
  };
  const src = (slot: number) => `goes-src-infrared-east-${slot}`;
  const fire = (type: string, e: object) => on.get(type)?.forEach((f) => f(e));
  return {
    map,
    comes: (slot: number) => (busy.delete(src(slot)), fire("sourcedata", { sourceId: src(slot), tile: {} })),
    fails: (slot: number) => (busy.delete(src(slot)), fire("error", { sourceId: src(slot) })),
    idle: () => fire("idle", {}),
    seen: (slot: number) => (layers.get(`goes-lyr-infrared-east-${slot}`) ?? 0) > 0,
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the satellite's pictures", () => {
  const start = () => {
    const m = fakeMap();
    const told: SatelliteShown[] = [];
    const pool = new SatellitePool(m.map as unknown as MlMap, "infrared", "east", (s) => told.push(s));
    return { ...m, told, pool };
  };

  it("names a picture only once it's in", () => {
    const { pool, told, comes, idle } = start();
    pool.update([A], when(A), 1);
    idle();
    expect(told).toEqual(["loading"]);
    comes(A);
    expect(told).toEqual(["loading", A]);
  });

  it("keeps the last one with its own time until the next is in", () => {
    const { pool, told, comes, seen } = start();
    pool.update([A], when(A), 1);
    comes(A);
    pool.update([A, B], when(B), 1);
    expect([told.at(-1), seen(A), seen(B)]).toEqual([A, true, false]);
    comes(B);
    expect([told.at(-1), seen(A), seen(B)]).toEqual([B, false, true]);
  });

  it("says that one failed and asks for it again", () => {
    const { pool, told, map, fails, comes } = start();
    pool.update([A], when(A), 1);
    fails(A);
    expect(told.at(-1)).toBe("failed");
    expect(map.addSource).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PICTURE_RETRY_MS);
    expect(map.addSource).toHaveBeenCalledTimes(2);
    comes(A);
    expect(told.at(-1)).toBe(A);
  });

  it("stays on the good one while the next fails", () => {
    const { pool, told, comes, fails, seen } = start();
    pool.update([A, B], when(A), 1);
    comes(A);
    fails(B);
    pool.update([A, B], when(B), 1);
    expect([told.at(-1), seen(A)]).toEqual([A, true]);
  });

  it("goes back to the last good one when the one on screen turns out empty", () => {
    const { pool, told, comes, fails, seen } = start();
    pool.update([A, B], when(B), 1);
    fails(B);
    expect(told.at(-1)).toBe("loading");
    comes(A);
    expect([told.at(-1), seen(A), seen(B)]).toEqual([A, true, false]);
  });

  it("goes on saying that nothing came while it tries again", () => {
    const { pool, told, fails } = start();
    pool.update([A], when(A), 1);
    fails(A);
    vi.advanceTimersByTime(PICTURE_RETRY_MS);
    fails(A);
    expect(told).toEqual(["loading", "failed"]);
  });
});
