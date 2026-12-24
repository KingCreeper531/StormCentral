import { describe, expect, it, vi } from "vitest";
import { ElevationTiles, type Pixels } from "./elevation-tiles";

const never = new AbortController().signal;
const px = () => new Uint8ClampedArray(4) as Pixels;

describe("ElevationTiles", () => {
  it("asks for a tile once, also when two want it at the same time", async () => {
    const load = vi.fn(async () => px());
    const tiles = new ElevationTiles(load, 10);
    // Shading and the 3D ground.
    const [a, b] = await Promise.all([tiles.get("9/1/1", never), tiles.get("9/1/1", never)]);
    expect(a).toBe(b);
    // Shading off and on again, or back where the map was.
    expect(await tiles.get("9/1/1", never)).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("lets go of the one not looked at for longest", async () => {
    const load = vi.fn(async () => px());
    const tiles = new ElevationTiles(load, 2);
    for (const key of ["a", "b", "a", "c"]) await tiles.get(key, never);
    await tiles.get("a", never);
    expect(load).toHaveBeenCalledTimes(3);
    await tiles.get("b", never);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("gives a request up only when nobody waits for it any more, and starts anew after that", async () => {
    const signals: AbortSignal[] = [];
    const load = vi.fn((_: string, signal: AbortSignal) => (signals.push(signal), new Promise<Pixels>((_ok, no) => signal.addEventListener("abort", () => no(signal.reason)))));
    const tiles = new ElevationTiles(load, 2);
    const [one, two] = [new AbortController(), new AbortController()];
    const gone = [tiles.get("a", one.signal), tiles.get("a", two.signal)].map((p) => expect(p).rejects.toThrow());
    one.abort();
    expect(signals[0]!.aborted).toBe(false);
    two.abort();
    expect(signals[0]!.aborted).toBe(true);
    void tiles.get("a", never);
    expect(load).toHaveBeenCalledTimes(2);
    await Promise.all(gone);
  });

  it("keeps nothing of one that failed", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("500")).mockResolvedValue(px());
    const tiles = new ElevationTiles(load, 2);
    await expect(tiles.get("a", never)).rejects.toThrow("500");
    await tiles.get("a", never);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
