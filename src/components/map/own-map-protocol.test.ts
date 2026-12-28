import { readFileSync } from "node:fs";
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

describe("the land of a map", () => {
  const LAND = { protomaps: "own-map://map/{z}/{x}/{y}", houses: "own-map://houses/{z}/{x}/{y}" };
  /** A map as far as it's needed. `view`: its tiles, and what came for each. */
  const map = (view: Record<string, { id: [number, number, number]; raw?: number[] }[]> = {}) => {
    const on: Record<string, (e: object) => void> = {};
    const tiles = (id: string) => (view[id] ?? []).map(({ id: [z, x, y], raw }) => ({ tileID: { canonical: { z, x, y } }, latestRawTileData: raw && new Uint8Array(raw).buffer }));
    return {
      on: (type: string, f: (e: object) => void) => void (on[type] = f),
      off: (type: string) => void delete on[type],
      getSource: (id: string) => (id in LAND ? { tiles: [LAND[id as keyof typeof LAND]] } : undefined),
      style: { tileManagers: Object.fromEntries(Object.keys(LAND).map((id) => [id, { getIds: () => tiles(id).map((_, i) => `${i}`), getTileByID: (i: string) => tiles(id)[Number(i)], getSource: () => ({ maxzoom: 15 }) }])) },
      refreshTiles: vi.fn(),
      fail: (sourceId: string, z: number, x: number, y: number) => on.error?.({ sourceId, tile: { tileID: { canonical: { z, x, y } } } }),
    };
  };
  let online: () => void;
  const watch = (m: ReturnType<typeof map>) => own.watchOwnMap(m as never, () => {});
  beforeEach(() => {
    vi.stubGlobal("window", { addEventListener: (type: string, f: () => void) => type === "online" && (online = f), removeEventListener: () => void (online = () => {}) });
    vi.stubGlobal("document", { hidden: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is there for the next map when one goes out of sight, without asking anyone", async () => {
    const leave = watch(map({ protomaps: [{ id: [6, 14, 25], raw: [0x1a, 7] }, { id: [6, 15, 25] }, { id: [16, 1, 1], raw: [1] }], houses: [{ id: [14, 3, 4], raw: [0x1a, 9] }] }));
    leave();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect([...new Uint8Array(await byMap())]).toEqual([0x1a, 7]);
    expect([...new Uint8Array(await own.ownTile("own-map://houses/14/3/4", new AbortController().signal))]).toEqual([0x1a, 9]);
    expect(gets).toHaveLength(0);
    expect(own.ownMapGone()).toBe(false);
    // One that hadn't come, and one that was cut out of a larger tile, are asked for.
    for (const url of ["own-map://map/6/15/25", "own-map://map/16/1/1"]) void own.ownTile(url, new AbortController().signal);
    expect(gets).toHaveLength(2);
    // And it isn't kept beyond that.
    await vi.advanceTimersByTimeAsync(11_000);
    void byMap();
    expect(gets).toHaveLength(3);
  });

  it("isn't kept when a map in sight gives way to another", () => {
    vi.stubGlobal("document", { hidden: false });
    watch(map({ protomaps: [{ id: [6, 14, 25], raw: [0x1a, 7] }] }))();
    void byMap();
    expect(gets).toHaveLength(1);
  });

  it("is asked for again where it failed: at once with the connection back, else ever later", async () => {
    const m = map();
    const leave = watch(m);
    m.fail("protomaps", 6, 14, 25);
    m.fail("protomaps", 6, 14, 25);
    m.fail("houses", 14, 3, 4);
    m.fail("radar", 5, 1, 1);
    online();
    expect(m.refreshTiles.mock.calls).toEqual([["protomaps", [{ z: 6, x: 14, y: 25 }]], ["houses", [{ z: 14, x: 3, y: 4 }]]]);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(m.refreshTiles).toHaveBeenCalledTimes(2);
    for (const [after, calls] of [[15_000, 3], [15_000, 3], [15_000, 4]] as const) {
      m.fail("protomaps", 6, 14, 25);
      await vi.advanceTimersByTimeAsync(after);
      expect(m.refreshTiles).toHaveBeenCalledTimes(calls);
    }
    m.fail("protomaps", 6, 14, 25);
    leave();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(m.refreshTiles).toHaveBeenCalledTimes(4);
  });

  it("MapLibre still has what this counts on", () => {
    const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
    for (const line of ["this.latestRawTileData = data.rawTileData;", "getTileByID(id) {", "getIds() {", 'this._source.fire(new ErrorEvent(ensureError(err), { tile }));'] ) expect(code).toContain(line);
  });
});
