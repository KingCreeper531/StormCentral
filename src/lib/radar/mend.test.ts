import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LostNote } from "@/components/radar/lost-note";
import type { RadarFrame } from "./frames";
import { RadarLayerManager, type BufferStatus, type RadarMap } from "./layer-manager";
import type { TileLike } from "./mend";

const SRC = "radar-src-";
const key = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** A map whose tiles go as MapLibre's do: one that fails stays "errored", says so once, and isn't asked for again. */
class FakeMap {
  layers = new Map<string, Record<string, unknown>>();
  style = { tileManagers: {} as Record<string, ReturnType<FakeMap["tiles"]>> };
  heard = new Map<string, Set<(e: unknown) => void>>();
  /** What the server answers with, by tile, and what it was asked for. */
  answer: (frame: string, tile: string) => number = () => 200;
  asked: string[] = [];
  moving = false;
  zoom = 2;
  view: [number, number, number, number] = [-180, -80, 180, 80];
  on = (t: string, f: (e: unknown) => void) => void this.heard.set(t, (this.heard.get(t) ?? new Set()).add(f));
  off = (t: string, f: (e: unknown) => void) => void this.heard.get(t)?.delete(f);
  fire = (t: string, e: unknown) => this.heard.get(t)?.forEach((f) => f(e));
  isMoving = () => this.moving;
  getZoom = () => this.zoom;
  getBounds = () => ({ getWest: () => this.view[0], getSouth: () => this.view[1], getEast: () => this.view[2], getNorth: () => this.view[3] });
  tiles(source: string) {
    const all = new Map<string, TileLike>();
    return {
      all,
      _inViewTiles: { getAllTiles: () => [...all.values()], getTileById: (k: string) => all.get(k) },
      _loadTile: async (tile: TileLike) => {
        const { z, x, y } = tile.tileID.canonical;
        this.asked.push(`${source.slice(SRC.length)} ${key(z, x, y)}`);
        await Promise.resolve();
        const status = this.answer(source.slice(SRC.length), key(z, x, y));
        tile.state = status === 200 ? "loaded" : "errored";
        if (status === 200 || status === 404) this.fire("sourcedata", { sourceId: source, tile });
        else this.fire("error", { sourceId: source, tile, error: new Error(`${status}`) });
      },
    };
  }
  add(source: string, z: number, x: number, y: number) {
    const tile: TileLike = { state: "loading", tileID: { key: key(z, x, y), overscaledZ: z, wrap: 0, canonical: { z, x, y } }, hasData: () => ["loaded", "reloading", "expired"].includes(tile.state) };
    const m = this.style.tileManagers[source]!;
    m.all.set(tile.tileID.key, tile);
    void m._loadTile(tile);
    return tile;
  }
  addSource(id: string) {
    this.style.tileManagers[id] = this.tiles(id);
    // Four tiles are the view.
    for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2]] as const) this.add(id, 2, x, y);
  }
  removeSource = (id: string) => void delete this.style.tileManagers[id];
  getSource = (id: string) => this.style.tileManagers[id];
  addLayer = (l: { id: string }) => void this.layers.set(l.id, {});
  removeLayer = (id: string) => void this.layers.delete(id);
  getLayer = (id: string) => this.layers.get(id);
  setPaintProperty() {}
  setLayoutProperty() {}
  isSourceLoaded = (id: string) => [...this.style.tileManagers[id]!.all.values()].every((t) => t.state === "loaded" || t.state === "errored");
}

const frame = (id: string, more: Partial<RadarFrame> = {}): RadarFrame => ({ id, time: 0, tileUrl: `https://radar.example/${id}/{z}/{x}/{y}.png`, maxzoom: 8, ...more });
let map: FakeMap;
let loop: RadarLayerManager;
let status: BufferStatus;
const start = async (frames = [frame("a")], show = 0) => {
  loop = new RadarLayerManager(map as unknown as RadarMap, { schedule: (fn) => fn(), onStatus: (s) => (status = s) });
  loop.sync(frames);
  loop.show(show);
  map.fire("render", {});
  await pass(1);
};
const pass = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
};
const again = () => map.asked.slice(4 * loop.frameList.length);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 29) });
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  map = new FakeMap();
});
afterEach(() => {
  loop.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a radar tile that failed", () => {
  it("is asked for again after three seconds, by itself, and the frame stays ready and on screen", async () => {
    let busy = true;
    map.answer = (_, t) => (busy && t === "2/1/1" ? 503 : 200);
    await start();
    expect(status).toMatchObject({ ready: [true], holed: [true] });
    busy = false;
    const ready: boolean[] = [];
    loop["opts"].onStatus = (s) => (ready.push(...s.ready), (status = s));
    await pass(2_900);
    expect(again()).toEqual([]);
    await pass(200);
    expect(again()).toEqual(["a 2/1/1"]);
    expect(ready).not.toContain(false);
    expect(loop.visibleId).toBe("a");
    expect(status).toMatchObject({ ready: [true], holed: [false] });
    // And that's that.
    await pass(300_000);
    expect(again()).toHaveLength(1);
  });

  it("one alone asks whether the server is back, less and less often, before the others follow", async () => {
    let down = true;
    map.answer = () => (down ? 503 : 200);
    await start([frame("a"), frame("b")], 1);
    await pass(3_100);
    // The one on screen.
    expect(again()).toEqual(["b 2/1/1"]);
    await pass(10_100);
    expect(again()).toHaveLength(2);
    await pass(30_100);
    expect(again()).toHaveLength(3);
    await pass(60_100);
    expect(again()).toHaveLength(4);
    down = false;
    await pass(60_100);
    expect(again()).toHaveLength(4 + 8);
    map.fire("render", {});
    map.fire("idle", {});
    expect(status).toMatchObject({ ready: [true, true], holed: [false, false] });
  });

  it("isn't asked for while the map moves or nobody looks", async () => {
    let busy = true;
    map.answer = (_, t) => (busy && t === "2/1/1" ? 503 : 200);
    await start();
    busy = false;
    map.moving = true;
    await pass(8_000);
    expect(again()).toEqual([]);
    vi.stubGlobal("document", { hidden: true });
    map.moving = false;
    await pass(8_000);
    expect(again()).toEqual([]);
    vi.stubGlobal("document", { hidden: false });
    await pass(1_100);
    expect(again()).toEqual(["a 2/1/1"]);
  });

  it("isn't one the server simply doesn't have: that's a dry one", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 404 : 200);
    await start();
    await pass(60_000);
    expect(again()).toEqual([]);
    expect([...status.bare!]).toEqual([]);
  });

  it("ends with the loop", async () => {
    map.answer = () => 503;
    await start();
    loop.destroy();
    await pass(120_000);
    expect(map.asked).toHaveLength(4);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("an empty square", () => {
  it("is told of after some seconds, until it's filled", async () => {
    let busy = true;
    map.answer = (_, t) => (busy && t === "2/1/1" ? 503 : 200);
    await start();
    await pass(3_000);
    expect([...status.bare!]).toEqual([]);
    await pass(3_000);
    expect([...status.bare!]).toEqual(["a"]);
    busy = false;
    await pass(10_000);
    expect([...status.bare!]).toEqual([]);
  });

  it("isn't one where a coarser tile stands in, or beyond the view", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    await start();
    await pass(8_000);
    expect([...status.bare!]).toEqual(["a"]);
    const coarser = map.add(`${SRC}a`, 1, 0, 0);
    await pass(1_100);
    expect([...status.bare!]).toEqual([]);
    map.style.tileManagers[`${SRC}a`]!.all.delete(coarser.tileID.key);
    await pass(8_000);
    expect([...status.bare!]).toEqual(["a"]);
    // The map goes east, and the square is out of sight.
    map.view = [10, -80, 180, 80];
    await pass(1_100);
    expect([...status.bare!]).toEqual([]);
  });

  it("of the next scan is told at once while the trouble lasts", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    await start();
    await pass(8_000);
    loop.sync([frame("a"), frame("b")]);
    loop.show(1);
    map.fire("render", {});
    await pass(1_100);
    expect([...status.bare!].sort()).toEqual(["a", "b"]);
  });

  it("is told in words that don't call it dry", () => {
    const says = (f: RadarFrame, part: boolean) => renderToStaticMarkup(createElement(LostNote, { frame: f, part })).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
    expect(says(frame("a"), true)).toBe("Part of the radar picture didn't load. An empty area there doesn't mean it's dry.");
    expect(says(frame("a", { forecast: true }), true)).toBe("Part of the forecast picture didn't load. An empty area there doesn't mean it stays dry.");
    expect(says(frame("a"), false)).toContain("The radar pictures couldn't be loaded.");
  });
});

it("finds in MapLibre what it needs", () => {
  const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
  // A tile's load doesn't touch its state before the answer: it stays "errored", and what stands in for it stays too.
  const load = /async _loadTile\(tile, id, state, hadData\) \{([\s\S]*?)\n\s*\}\n\s*_unloadTile/.exec(code)![1]!;
  expect(load.split("await")[0]).not.toContain("tile.state");
  expect(load).toMatch(/status !== 404[\s\S]*ErrorEvent\([\s\S]*tile/);
  const built = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.mjs", "utf8");
  for (const name of ["_loadTile", "_inViewTiles", "getAllTiles", "getTileById", "tileManagers", "overscaledZ"]) expect(built).toContain(name);
});
