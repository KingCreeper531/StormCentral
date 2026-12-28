import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (r: { url: string }, abort: AbortController) => Promise<{ data: ArrayBuffer }>;
const TILE = "own-map://map/6/14/25";
const month = { month: "2026-12", cover: null };
let handler: Handler;
let gets: { url: string; signal?: AbortSignal; come: (bytes?: number[]) => void; fail: () => void }[];
let own: typeof import("./own-map-protocol");

vi.mock("@/lib/own-map/tiles", () => ({
  /** Its own tests are in tiles.test.ts: here it only says who asked for what. */
  OwnTiles: class {
    month = async () => month;
    get = (what: string, z: number, x: number, y: number, signal?: AbortSignal) =>
      new Promise((ok, no) => gets.push({ url: `own-map://${what}/${z}/${x}/${y}`, signal, come: (bytes = [0x1a, 1]) => ok({ data: new Uint8Array(bytes).buffer, from: "own" }), fail: () => no(new Error("no")) }));
  },
}));

beforeEach(async () => {
  vi.useFakeTimers();
  gets = [];
  vi.resetModules();
  vi.doMock("maplibre-gl", () => ({ addProtocol: (_: string, h: Handler) => (handler = h) }));
  own = await import("./own-map-protocol");
  own.startOwnMap(() => false);
});
afterEach(() => void vi.useRealTimers());

const byMap = (stop = new AbortController()) => handler({ url: TILE }, stop).then((r) => r.data);
const byPicture = (stop = new AbortController()) => own.ownTile(TILE, stop.signal);

describe("a tile that the map and the picture before it both want", () => {
  it.each([["the picture", byPicture, byMap], ["the map", byMap, byPicture]])("is asked for once when %s comes first, and each gets a copy of its own", async (_, first, second) => {
    const a = first();
    const b = second();
    expect(gets.map((g) => g.url)).toEqual([TILE]);
    gets[0]!.come();
    const [one, two] = await Promise.all([a, b]);
    // What MapLibre does with its own: it goes to a worker.
    structuredClone(one, { transfer: [one] });
    expect([one.byteLength, [...new Uint8Array(two)]]).toEqual([0, [0x1a, 1]]);
    // A moment later it's still here, but not for good.
    expect((await second()).byteLength).toBe(2);
    expect(gets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(11_000);
    void first();
    expect(gets).toHaveLength(2);
  });

  it("goes on for one when the other no longer wants it, and stops when nobody does", async () => {
    const [left, stays] = [new AbortController(), new AbortController()];
    const a = byPicture(left);
    const b = byMap(stays);
    left.abort();
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    expect(gets[0]!.signal!.aborted).toBe(false);
    stays.abort();
    await expect(b).rejects.toMatchObject({ name: "AbortError" });
    expect(gets[0]!.signal!.aborted).toBe(true);
    void byMap();
    expect(gets).toHaveLength(2);
  });

  it("is asked for anew after it failed", async () => {
    const a = byPicture();
    gets[0]!.fail();
    await expect(a).rejects.toThrow("no");
    const b = byMap();
    gets[1]!.come();
    expect((await b).byteLength).toBe(2);
  });
});

describe("whether there's a map to be had at all", () => {
  const four = async (end: "come" | "fail") => {
    const all = [0, 1, 2, 3].map((x) => own.ownTile(`own-map://map/6/${x}/25`, new AbortController().signal).catch(() => {}));
    gets.forEach((g) => g[end]());
    await Promise.all(all);
  };

  it("is no for the next map too once four tiles have failed and none came, until one does", async () => {
    expect(own.ownMapGone()).toBe(false);
    await four("fail");
    expect(own.ownMapGone()).toBe(true);
    const there = own.ownMapThere(new AbortController().signal);
    gets.at(-1)!.come();
    expect(await there).toBe(true);
    expect(own.ownMapGone()).toBe(false);
  });

  it("stays yes when one has come and others fail", async () => {
    const first = byPicture();
    gets[0]!.come();
    await first;
    gets = [];
    await four("fail");
    expect(own.ownMapGone()).toBe(false);
  });
});
