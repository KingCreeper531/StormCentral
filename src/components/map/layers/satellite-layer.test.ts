import type { Map as MlMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("maplibre-gl", () => ({ addProtocol: vi.fn() }));
import { FILLING_MS, SatellitePool, TILE_RETRY_MS, type SatelliteShown } from "./satellite-layer";

const SLOT = 600_000;
const A = Date.UTC(2026, 11, 28, 20, 20);
const B = A + SLOT;
/** The loop's time a picture is shown at: 20 minutes after its own. */
const when = (slot: number) => slot + 2 * SLOT;

const tile = (x: number, state: string) => ({ state, tileID: { canonical: { z: 5, x, y: 14 } } });

/** What of MapLibre the pool needs; `busy` sources are still loading. */
function fakeMap() {
  const sources = new Set<string>();
  const layers = new Map<string, number>();
  const busy = new Set<string>();
  const on = new Map<string, Set<(e: object) => void>>();
  const refreshTiles = vi.fn();
  const map = {
    refreshTiles,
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
    refreshTiles,
    comes: (slot: number, x = 0) => (busy.delete(src(slot)), fire("sourcedata", { sourceId: src(slot), tile: tile(x, "loaded") })),
    fails: (slot: number, x = 0) => (busy.delete(src(slot)), fire("error", { sourceId: src(slot), tile: tile(x, "errored") })),
    moves: (slot: number) => (busy.add(src(slot)), fire("moveend", {}), fire("sourcedata", { sourceId: src(slot) })),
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

  it("says that one failed and asks for the failed tile alone again, each time later", () => {
    const { pool, told, map, refreshTiles, fails, comes } = start();
    pool.update([A], when(A), 1);
    comes(A, 1);
    fails(A, 2);
    expect(told.at(-1)).toBe("failed");
    vi.advanceTimersByTime(TILE_RETRY_MS[0]);
    expect(refreshTiles.mock.calls).toEqual([[`goes-src-infrared-east-${A}`, [{ z: 5, x: 2, y: 14 }]]]);
    fails(A, 2);
    vi.advanceTimersByTime(TILE_RETRY_MS[1] - 1);
    expect(refreshTiles).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(refreshTiles).toHaveBeenCalledTimes(2);
    comes(A, 2);
    expect(told).toEqual(["loading", A, "failed", A]);
    vi.advanceTimersByTime(TILE_RETRY_MS[3]);
    expect(refreshTiles).toHaveBeenCalledTimes(2);
    // The others stayed where they were.
    expect(map.addSource).toHaveBeenCalledTimes(1);
  });

  it("says so when a map that was moved stays bare, and not for a moment's filling up", () => {
    const { pool, told, comes, moves } = start();
    pool.update([A], when(A), 1);
    comes(A);
    moves(A);
    vi.advanceTimersByTime(FILLING_MS - 100);
    comes(A, 1);
    vi.advanceTimersByTime(FILLING_MS);
    expect(told).toEqual(["loading", A]);
    moves(A);
    vi.advanceTimersByTime(FILLING_MS);
    expect(told).toEqual(["loading", A, "loading"]);
    comes(A, 2);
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
    vi.advanceTimersByTime(TILE_RETRY_MS[0]);
    fails(A);
    expect(told).toEqual(["loading", "failed"]);
  });
});
