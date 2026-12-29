import { describe, expect, it } from "vitest";
import { ElevationTiles, type Pixels } from "./elevation-tiles";
import { coarseZoom, GroundFirst, part } from "./ground-first";

const N = 256;
const ground = (height: (x: number, y: number) => number): Pixels => {
  const px = new Uint8ClampedArray(N * N * 4) as Pixels;
  for (let i = 0; i < N * N; i++) {
    const v = Math.round((height(i % N, Math.floor(i / N)) + 32768) * 256);
    px.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4);
  }
  return px;
};
const at = (px: Uint8ClampedArray, x: number, y: number) => ((px[(y * N + x) * 4]! << 16) | (px[(y * N + x) * 4 + 1]! << 8) | px[(y * N + x) * 4 + 2]!) / 256 - 32768;
const never = new AbortController().signal;
const soon = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Tiles that come when they're told to: coarse ones (zoom 9 and less) are a mountain, fine ones 3000 m. */
function setup(fails = false) {
  const come = new Map<string, () => void>();
  const stopped: string[] = [];
  const again: [string, string[]][] = [];
  const tiles = new ElevationTiles((key, signal) => {
    if (Number(key.split("/")[0]) <= 9) return Promise.resolve(ground((x) => 2000 + x * 8));
    return new Promise((yes, no) => {
      signal.addEventListener("abort", () => (stopped.push(key), no(new Error("stopped"))));
      come.set(key, () => (fails ? no(new Error("503")) : yes(ground(() => 3000))));
    });
  }, 50);
  const first = new GroundFirst({ tiles, again: (source, keys) => again.push([source, keys]), wait: () => soon(1) as Promise<void> });
  return { come, stopped, again, first };
}

describe("ground that is still on its way", () => {
  it("is drawn from a coarser tile, never flat, and asked for again when it's here", async () => {
    const { come, again, first } = setup();
    const px = await first.get("shade", "12/776/1504", never);
    // A slope in the coarse one, and a slope in its part.
    expect(at(px, 255, 9)).toBeGreaterThan(at(px, 0, 9) + 100);
    expect(again).toEqual([]);
    come.get("12/776/1504")!();
    await soon(20);
    expect(again[0]).toEqual(["shade", ["12/776/1504"]]);
    expect(at(await first.get("shade", "12/776/1504", never), 7, 7)).toBe(3000);
    // Drawn now: nothing more is asked.
    const asked = again.length;
    await soon(30);
    expect(again.length).toBeLessThanOrEqual(asked + 1);
    first.rest("shade", () => true);
    expect(again.length).toBeLessThanOrEqual(asked + 1);
  });

  it("keeps the coarse heights when the fine ones never come, and tries once more when the map has moved", async () => {
    const { come, again, first } = setup(true);
    const px = await first.get("3d", "12/776/1504", never);
    come.get("12/776/1504")!();
    await soon(20);
    expect(at(px, 100, 100)).toBeGreaterThan(2000);
    expect(again).toEqual([]);
    first.rest("3d", () => true);
    expect(again).toEqual([["3d", ["12/776/1504"]]]);
  });

  it("gets the fine heights also onto a map that draws the coarse ones very late", async () => {
    const { come, again, first } = setup();
    await first.get("shade", "12/776/1504", never);
    first.idle("shade");
    expect(again).toEqual([]);
    come.get("12/776/1504")!();
    // Longer than it goes on asking by itself.
    await soon(80);
    const asked = again.length;
    first.idle("shade");
    expect(again).toHaveLength(asked + 1);
    await first.get("shade", "12/776/1504", never);
    first.idle("shade");
    expect(again).toHaveLength(asked + 1);
  });

  it("doesn't wait for what has left the view, and gets it when it's back", async () => {
    const { stopped, again, first } = setup();
    await first.get("shade", "12/776/1504", never);
    first.rest("shade", () => false);
    await soon();
    expect(stopped).toEqual(["12/776/1504"]);
    first.rest("shade", () => true);
    expect(again).toEqual([["shade", ["12/776/1504"]]]);
  });

  it("stops what is still coming when the source is gone, and leaves what another one waits for", async () => {
    const { stopped, first } = setup();
    await first.get("shade", "12/776/1504", never);
    await first.get("shade", "12/777/1504", never);
    await first.get("3d", "12/777/1504", never);
    first.drop("shade");
    await soon();
    expect(stopped).toEqual(["12/776/1504"]);
  });

  it("stops both when nobody wants the tile before anything came", async () => {
    const stop = new AbortController();
    const asked: string[] = [];
    const tiles = new ElevationTiles((key, signal) => {
      asked.push(key);
      return new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("stopped"))));
    }, 9);
    const got = new GroundFirst({ tiles, again: () => {} }).get("shade", "12/776/1504", stop.signal);
    stop.abort();
    await expect(got).rejects.toThrow();
    expect(asked).toEqual(["9/97/188"]);
  });

  it("fails only when neither comes", async () => {
    const tiles = { kept: new Map(), get: () => Promise.reject(new Error("offline")) };
    await expect(new GroundFirst({ tiles, again: () => {} }).get("shade", "12/1/1", never)).rejects.toThrow("offline");
  });

  it("needs a handful of coarse tiles for a tilted view, each farther out than what it stands for", () => {
    expect([7, 8, 9, 10, 11, 12, 13].map(coarseZoom)).toEqual([4, 5, 6, 7, 7, 9, 9]);
  });

  it("asks for the coarse ones first, and for the fine ones without them when they take long", async () => {
    const asked: string[] = [];
    const tiles = new ElevationTiles((key) => (asked.push(key), new Promise<Pixels>(() => {})), 9);
    let late = () => {};
    void new GroundFirst({ tiles, again: () => {}, wait: () => new Promise((r) => (late = r)) }).get("shade", "13/1552/3008", never);
    await soon(5);
    expect(asked).toEqual(["9/97/188"]);
    late();
    await soon(5);
    expect(asked).toEqual(["9/97/188", "13/1552/3008"]);
  });

  it("sends off no fine tile before the whole view has something, its horizon too", async () => {
    const asked: string[] = [];
    const come = new Map<string, () => void>();
    const tiles = new ElevationTiles((key) => (asked.push(key), new Promise((yes) => come.set(key, () => yes(ground(() => 5))))), 9);
    const first = new GroundFirst({ tiles, again: () => {}, wait: () => new Promise(() => {}) });
    void first.get("shade", "13/1552/3008", never);
    void first.get("3d", "5/6/11", never);
    come.get("9/97/188")!();
    await soon(5);
    expect(asked).toEqual(["9/97/188", "5/6/11"]);
    come.get("5/6/11")!();
    await soon(5);
    expect(asked).toEqual(["9/97/188", "5/6/11", "13/1552/3008"]);
  });

  it("lets a fine tile go after a while also when ever new coarse ones hang", async () => {
    const asked: string[] = [];
    const late: (() => void)[] = [];
    const tiles = new ElevationTiles((key) => (asked.push(key), new Promise<Pixels>(() => {})), 9);
    const first = new GroundFirst({ tiles, again: () => {}, wait: () => new Promise((r) => late.push(r)) });
    void first.get("shade", "12/776/1504", never);
    const its = late.length;
    void first.get("shade", "12/900/1504", never);
    for (const go of late.slice(0, its)) go();
    await soon(5);
    expect(asked).toEqual(["9/97/188", "9/112/188", "12/776/1504"]);
  });

  it("holds back only what lies in a coarse tile that hangs", async () => {
    const asked: string[] = [];
    const tiles = new ElevationTiles((key) => (asked.push(key), key === "9/97/188" ? Promise.resolve(ground(() => 5)) : new Promise<Pixels>(() => {})), 9);
    // Two seconds are over at once, four never.
    const first = new GroundFirst({ tiles, again: () => {}, wait: (ms) => (ms < 4000 ? (soon(1) as Promise<void>) : new Promise(() => {})) });
    void first.get("shade", "12/900/1504", never);
    void first.get("shade", "12/776/1504", never);
    await soon(10);
    expect(asked).toEqual(["9/112/188", "9/97/188", "12/776/1504"]);
  });

  it("takes the coarse heights from what is here or on its way, and loads no second tile for them", async () => {
    const asked: string[] = [];
    const tiles = new ElevationTiles((key) => (asked.push(key), key.startsWith("9/") ? soon(2).then(() => ground(() => 5)) : new Promise<Pixels>(() => {})), 9);
    const first = new GroundFirst({ tiles, again: () => {}, wait: () => soon(1) as Promise<void> });
    // Zoom 10 alone would ask for one of zoom 7, and the one of zoom 9 for one of zoom 6.
    await Promise.all([first.get("shade", "12/776/1504", never), first.get("3d", "10/194/376", never), first.get("3d", "9/97/188", never)]);
    expect(at(await first.get("3d", "11/388/752", never), 9, 9)).toBe(5);
    expect(asked.filter((k) => Number(k.split("/")[0]) < 10)).toEqual(["9/97/188"]);
  });

  it("fits its neighbors at the edges", () => {
    const px = ground((x, y) => x * 10 + y);
    const [west, east] = [part(px, N, 3, 2, 5), part(px, N, 3, 3, 5)];
    expect(at(east, 0, 40) - at(west, 255, 40)).toBeCloseTo(10 / 8, 1);
  });
});
