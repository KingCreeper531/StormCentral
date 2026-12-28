import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askAgain } from "./photo-again";

type Heard = (e: unknown) => void;
function fakeMap() {
  const heard: Record<string, Heard[]> = {};
  const refreshTiles = vi.fn();
  const map = {
    on: (type: string, f: Heard) => void (heard[type] ??= []).push(f),
    off: (type: string, f: Heard) => void (heard[type] = (heard[type] ?? []).filter((g) => g !== f)),
    getSource: () => ({}),
    refreshTiles,
  };
  return { map: map as unknown as Parameters<typeof askAgain>[0], refreshTiles, fire: (type: string, e: unknown) => heard[type]?.forEach((f) => f(e)) };
}
const at = { x: 1, y: 2, z: 14 };
const event = (sourceId: string, state = "errored") => ({ sourceId, tile: { state, tileID: { canonical: at } } });

describe("a picture of the ground that didn't come", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is asked for again after 2, 6 and 20 seconds, and then left alone", () => {
    const { map, refreshTiles, fire } = fakeMap();
    askAgain(map, ["photos"]);
    for (const [i, wait] of [2_000, 6_000, 20_000].entries()) {
      fire("error", event("photos"));
      fire("error", event("photos")); // The same tile, told twice.
      vi.advanceTimersByTime(wait - 1);
      expect(refreshTiles).toHaveBeenCalledTimes(i);
      vi.advanceTimersByTime(1);
      expect(refreshTiles).toHaveBeenCalledTimes(i + 1);
    }
    expect(refreshTiles).toHaveBeenLastCalledWith("photos", [at]);
    fire("error", event("photos"));
    vi.runAllTimers();
    expect(refreshTiles).toHaveBeenCalledTimes(3);
  });

  it("isn't drawn before it has come", () => {
    const { map, refreshTiles, fire } = fakeMap();
    askAgain(map, ["photos"]);
    // What MapLibre 6.13 does to it.
    const e = event("photos");
    refreshTiles.mockImplementation(() => void (e.tile.state = "expired"));
    fire("error", e);
    vi.advanceTimersByTime(2_000);
    expect(e.tile.state).toBe("loading");
  });

  it("starts over once it came, and leaves other sources and a map that's gone alone", () => {
    const { map, refreshTiles, fire } = fakeMap();
    const stop = askAgain(map, ["photos"]);
    fire("error", event("radar"));
    fire("error", {});
    vi.runAllTimers();
    expect(refreshTiles).not.toHaveBeenCalled();
    fire("error", event("photos"));
    vi.advanceTimersByTime(2_000);
    fire("sourcedata", event("photos", "loaded"));
    fire("error", event("photos"));
    vi.advanceTimersByTime(2_000);
    expect(refreshTiles).toHaveBeenCalledTimes(2);
    fire("error", event("photos"));
    stop();
    vi.runAllTimers();
    expect(refreshTiles).toHaveBeenCalledTimes(2);
  });
});
