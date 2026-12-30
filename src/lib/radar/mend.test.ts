import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LostNote } from "@/components/radar/lost-note";
import type { RadarFrame } from "./frames";
import { RadarLayerManager, type BufferStatus, type RadarMap } from "./layer-manager";
import type { TileLike } from "./mend";

/** The page can't get ./mend, over the same bad line or because it's an old page. */
const file = vi.hoisted(() => ({ gone: false }));
vi.mock("./mend", async (real) => {
  const code = await real<typeof import("./mend")>();
  return {
    ...code,
    mend: (l: RadarLayerManager) => {
      if (file.gone) throw new Error("The file didn't come");
      return code.mend(l);
    },
  };
});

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
  /** How long it takes for that; Infinity: it takes the question and says nothing; below 0: one after the other. */
  takes = 0;
  /** The same for single ones ("a 2/1/1"). */
  slow: Record<string, number> = {};
  /** So many at once, as in MapLibre's queue: the others wait, and one that is given up on there is dropped without a word. */
  lanes = Infinity;
  private busy = 0;
  private uid = 0;
  private line: (() => void)[] = [];
  private next() {
    while (this.busy < this.lanes && this.line.length) this.line.shift()!();
  }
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
        const stop = (tile.abortController = new AbortController());
        if (this.lanes < Infinity) {
          await new Promise<void>((r) => {
            this.line.push(() => {
              if (stop.signal.aborted) return;
              this.busy++;
              r();
            });
            this.next();
          });
        }
        this.asked.push(`${source.slice(SRC.length)} ${key(z, x, y)}`);
        let status = this.answer(source.slice(SRC.length), key(z, x, y));
        const takes = this.slow[`${source.slice(SRC.length)} ${key(z, x, y)}`] ?? this.takes;
        await new Promise<void>((r) => {
          stop.signal.addEventListener("abort", () => ((status = 0), r()));
          if (takes < 0) setTimeout(r, this.asked.length * 5);
          else if (takes === 0) r();
          else if (takes < Infinity) setTimeout(r, takes);
        });
        if (this.lanes < Infinity) {
          this.busy--;
          this.next();
        }
        tile.state = status === 200 ? "loaded" : "errored";
        if (status === 200 || status === 404) this.fire("sourcedata", { sourceId: source, tile });
        else this.fire("error", { sourceId: source, tile, error: new Error(`${status}`) });
      },
    };
  }
  add(source: string, z: number, x: number, y: number) {
    const tile: TileLike = { state: "loading", uid: ++this.uid, tileID: { key: key(z, x, y), overscaledZ: z, wrap: 0, canonical: { z, x, y } }, hasData: () => ["loaded", "reloading", "expired"].includes(tile.state) };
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
  removeSource = (id: string) => {
    for (const t of this.style.tileManagers[id]?.all.values() ?? []) t.abortController?.abort();
    delete this.style.tileManagers[id];
  };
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
  if (map.takes < 0) await pass(200);
};
const pass = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
};
const again = () => map.asked.slice(4 * loop.frameList.length);

/** The first load of a file takes real time, which the made-up clock of these tests doesn't wait for: on a busy computer it came too late for the first of them. */
beforeAll(async () => void (await import("./mend")));
beforeEach(() => {
  file.gone = false;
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
    expect([...status.bare!.keys()]).toEqual([]);
  });

  it("is missing until its answer is there, however long that takes", async () => {
    let busy = true;
    map.answer = () => (busy ? 503 : 200);
    await start();
    map.takes = 9_000;
    const seen: string[] = [];
    loop["opts"].onStatus = (s) => ((status = s), seen.push(`${s.failed[0] ? "failed" : "ready"} ${s.holed[0]} ${[...s.bare!.keys()]}`));
    // Asked at 3 s, and the error comes at 12: the empty frame isn't a whole one in between, and the note stays.
    await pass(6_500);
    seen.length = 0;
    await pass(12_000);
    expect([...status.bare!.keys()]).toEqual(["a"]);
    expect(status).toMatchObject({ failed: [true], ready: [false], holed: [true] });
    expect(new Set(seen.map((x) => x.replace(/ a$/, "")))).not.toContain("ready false");
    busy = false;
    map.takes = 0;
    await pass(40_000);
    expect(status).toMatchObject({ failed: [false], ready: [true], holed: [false] });
  });

  it("has failed again when a server says nothing, and is asked for later", async () => {
    map.answer = () => 503;
    await start();
    map.answer = () => 200;
    map.takes = Infinity;
    for (let i = 0; i < 30; i++) {
      await pass(1_000);
      expect(status).toMatchObject({ failed: [true], ready: [false], holed: [true] });
    }
    expect([...status.bare!.keys()]).toEqual(["a"]);
    // One question at a time, given up after a quarter of a minute.
    expect(again().length).toBeLessThanOrEqual(2);
    map.takes = 0;
    await pass(60_000);
    expect(status).toMatchObject({ failed: [false], ready: [true], holed: [false] });
  });

  it("stays missing when the list of scans changes while the server says nothing, and is asked for sooner then", async () => {
    map.answer = (f) => (f === "a" ? 503 : 200);
    await start();
    await pass(3_100 + 10_100);
    const before = again().length;
    map.takes = Infinity;
    loop.sync([frame("a"), frame("b")]);
    map.fire("render", {});
    await pass(2_100);
    expect(map.asked.slice(4 + before).filter((x) => x.startsWith("a"))).toEqual([expect.stringMatching(/^a /)]);
    for (let i = 0; i < 20; i++) {
      await pass(1_000);
      expect(status.failed[0]).toBe(true);
    }
    map.takes = 0;
    map.answer = () => 200;
    loop.sync([frame("a"), frame("b"), frame("c")]);
    map.fire("render", {});
    await pass(20_000);
    expect(status.failed).toEqual([false, false, false]);
    expect(status.holed[0]).toBe(false);
  });

  it("comes also on a line that takes 20 or 30 seconds for each", async () => {
    for (const takes of [20_000, 30_000]) {
      map = new FakeMap();
      map.answer = () => 503;
      await start();
      map.answer = () => 200;
      map.takes = takes;
      await pass(150_000);
      expect(status).toMatchObject({ ready: [true], holed: [false] });
      // Four, of which one was given up on once or twice.
      expect(again().length).toBeLessThanOrEqual(6);
      loop.destroy();
    }
  });

  it("isn't the only one: beside it, one whose first question gets no answer is asked for anew", async () => {
    map.answer = (f, t) => (f === "a" && t === "2/1/1" ? 503 : 200);
    map.slow = { "a 2/2/2": Infinity };
    await start();
    map.answer = () => 200;
    await pass(40_000);
    // The failed one is back; the other may still be on its way.
    expect(again()).toEqual(["a 2/1/1"]);
    expect(status).toMatchObject({ ready: [false], holed: [true] });
    map.slow = {};
    await pass(25_000);
    expect(again()).toEqual(["a 2/1/1", "a 2/2/2"]);
    expect(status).toMatchObject({ ready: [true], holed: [false] });
    await pass(300_000);
    expect(again()).toHaveLength(2);
  });

  it("comes also on a line that takes 50 to 240 seconds for each, no later than the others do by themselves", async () => {
    for (const [takes, within] of [[50_000, 200_000], [70_000, 260_000], [110_000, 500_000]] as const) {
      map = new FakeMap();
      map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
      map.slow = { "a 2/1/1": 0 };
      map.takes = takes;
      await start();
      map.answer = () => 200;
      map.slow = {};
      // Of the other three one is given up on to see whether the line is dead. The rest come as they would have.
      await pass(takes + 2_000);
      const states = map.style.tileManagers[`${SRC}a`]!._inViewTiles.getAllTiles().map((t) => t.state);
      expect(states.filter((x) => x === "loaded").length).toBeGreaterThanOrEqual(takes < 100_000 ? 2 : 0);
      await pass(within - takes);
      expect(status).toMatchObject({ ready: [true], holed: [false] });
      loop.destroy();
    }
  });

  it("is asked for anew also when it was given up on while it waited in MapLibre's queue", async () => {
    map.lanes = 2;
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    map.takes = Infinity;
    map.slow = { "a 2/1/1": 0 };
    await start();
    // Two hang, and one waits behind them.
    expect(map.asked).toHaveLength(3);
    map.answer = () => 200;
    map.takes = 0;
    map.slow = {};
    await pass(200_000);
    const states = map.style.tileManagers[`${SRC}a`]!._inViewTiles.getAllTiles().map((t) => t.state);
    expect(states).toEqual(["loaded", "loaded", "loaded", "loaded"]);
    expect(status).toMatchObject({ ready: [true], holed: [false] });
  });

  it("doesn't keep new scans out when a server says nothing for a minute: dead questions leave MapLibre's few lanes", async () => {
    map.lanes = 16;
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    map.takes = Infinity;
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    map.slow = Object.fromEntries(ids.map((f) => [`${f} 2/1/1`, 0]));
    await start(ids.map((f) => frame(f)));
    for (let i = 0; i < 50; i++) {
      map.fire("render", {});
      await pass(1_000);
    }
    loop.sync([...ids, "new"].map((f) => frame(f)));
    map.fire("render", {});
    await pass(10_000);
    map.answer = () => 200;
    map.takes = 0;
    map.slow = {};
    for (let i = 0; i < 40; i++) {
      map.fire("render", {});
      await pass(1_000);
    }
    expect([status.ready.every(Boolean), status.holed.some(Boolean)]).toEqual([true, false]);
  });

  it("isn't waited out when it was asked for in a silence that is over: newer ones are answered", async () => {
    map.answer = () => 503;
    await start([frame("a")]);
    map.takes = Infinity;
    // Asked at 3 s, given up on at 18, asked again at 28 with twice the time, and at 88 with four times.
    await pass(89_000);
    const ofA = () => map.asked.filter((x) => x.startsWith("a ")).length;
    const before = ofA();
    map.answer = () => 200;
    map.takes = 0;
    loop.sync([frame("a"), frame("b")]);
    map.fire("render", {});
    await pass(35_000);
    expect(ofA()).toBeGreaterThan(before);
    expect(status).toMatchObject({ ready: [true, true], holed: [false, false] });
  });

  it("frees MapLibre's lanes when the browser says a moment after the tile that it was asked for after the probe", async () => {
    let says: (list: { getEntries: () => object[] }) => void = () => {};
    vi.stubGlobal("PerformanceObserver", class {
      constructor(f: typeof says) {
        says = f;
      }
      observe() {}
      disconnect() {}
    });
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    map.slow = { "a 2/1/1": 0, "a 2/1/2": 47_500 };
    map.takes = Infinity;
    await start([frame("a")]);
    await pass(47_400);
    const dead = map.asked.filter((x) => x === "a 2/2/2").length;
    map.answer = () => 200;
    map.takes = 0;
    // The tile is in, the look after it too, and only then the browser's word.
    await pass(1_500);
    says({ getEntries: () => [{ name: "https://radar.example/a/2/1/2.png", startTime: Date.now() - 500 - performance.timeOrigin, duration: 400, responseStatus: 200 }] });
    await pass(12_000);
    expect(map.asked.filter((x) => x === "a 2/2/2").length).toBe(dead + 1);
    expect(status).toMatchObject({ ready: [true], holed: [false] });
  });

  it("that goes with its scan while it waits in MapLibre's queue doesn't hold up the others", async () => {
    map.answer = () => 503;
    await start([frame("a"), frame("b")]);
    // Something else has all the lanes, and the first question waits behind it.
    map.lanes = 0;
    await pass(4_000);
    loop.sync([frame("b"), frame("c")]);
    loop.show(0);
    map.answer = () => 200;
    map.lanes = 16;
    map.fire("render", {});
    await pass(6_000);
    expect(status).toMatchObject({ ready: [true, true], holed: [false, false] });
  });

  it("comes also when all of MapLibre's lanes are held by dead questions of other scans, in which none failed", async () => {
    map.lanes = 16;
    map.answer = (f, t) => (f === "f" && t === "2/1/1" ? 503 : 200);
    const ids = ["a", "b", "c", "d", "e", "f"];
    map.takes = Infinity;
    map.slow = Object.fromEntries(["2/1/1", "2/2/1", "2/1/2", "2/2/2"].map((t) => [`f ${t}`, 0]));
    await start(ids.map((f) => frame(f)), 5);
    for (let i = 0; i < 60; i++) {
      map.fire("render", {});
      await pass(1_000);
    }
    map.answer = () => 200;
    map.takes = 0;
    map.slow = {};
    for (let i = 0; i < 40; i++) {
      map.fire("render", {});
      await pass(1_000);
    }
    // (The others' last ones may be waited for as MapLibre does, once nothing is missing any more.)
    expect([status.ready[5], status.holed.some(Boolean)]).toEqual([true, false]);
  });

  it("is given up on in time also while new scans keep coming in", async () => {
    map.answer = (f, t) => (f === "a" && t === "2/1/1" ? 503 : 200);
    map.slow = { "a 2/2/2": Infinity };
    await start();
    map.answer = () => 200;
    map.slow = {};
    const frames = [frame("a")];
    for (let i = 0; i < 5; i++) {
      await pass(20_000);
      frames.push(frame(`n${i}`));
      loop.sync(frames);
      map.fire("render", {});
    }
    expect(map.asked.filter((x) => x === "a 2/2/2")).toHaveLength(2);
    expect(status.holed[0]).toBe(false);
  });

  it("isn't given up on at its first question while others still come in", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    map.slow = { "a 2/2/1": 40_000, "a 2/1/2": 75_000, "a 2/2/2": 110_000 };
    await start();
    map.answer = () => 200;
    await pass(130_000);
    expect(again()).toEqual(["a 2/1/1"]);
    expect(status).toMatchObject({ ready: [true], holed: [false] });
  });

  it("has nothing to do with a frame in which none failed: MapLibre waits for its tiles as it always did", async () => {
    map.slow = { "b 2/2/2": Infinity };
    map.answer = (f, t) => (f === "a" && t === "2/1/1" ? 503 : 200);
    await start([frame("a"), frame("b")]);
    map.fire("render", {});
    await pass(200_000);
    expect(map.asked.filter((x) => x === "b 2/2/2")).toHaveLength(1);
  });

  it("that never comes doesn't hold up the others", async () => {
    let down = true;
    map.answer = (_, t) => (down || t === "2/1/1" ? 503 : 200);
    await start();
    // The first in line fails, and the server is back for the others.
    await pass(3_100);
    expect(again()).toEqual(["a 2/1/1"]);
    down = false;
    await pass(10_100);
    const states = map.style.tileManagers[`${SRC}a`]!._inViewTiles.getAllTiles().map((t) => `${t.tileID.key} ${t.state}`);
    expect(states).toEqual(["2/1/1 errored", "2/2/1 loaded", "2/1/2 loaded", "2/2/2 loaded"]);
    expect(status).toMatchObject({ ready: [true], holed: [true] });
  });

  it("is asked for and told also where finer ones from before zooming out lie over a part of it", async () => {
    let busy = false;
    map.answer = () => (busy ? 503 : 200);
    await start();
    busy = true;
    const { all } = map.style.tileManagers[`${SRC}a`]!;
    // The four stay, a quarter of each new square.
    map.zoom = 1;
    const coarse = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => map.add(`${SRC}a`, 1, x!, y!));
    await pass(7_000);
    expect([...status.bare!.keys()]).toEqual(["a"]);
    expect(status.holed).toEqual([true]);
    busy = false;
    await pass(12_000);
    expect(coarse.map((t) => t.state)).toEqual(["loaded", "loaded", "loaded", "loaded"]);
    expect(status.holed).toEqual([false]);
    expect([...status.bare!.keys()]).toEqual([]);
    expect(all.size).toBe(8);
  });

  it("isn't told where finer ones cover all of it that's in view, but still counts as missing", async () => {
    await start();
    map.answer = () => 503;
    map.view = [-89, 1, -1, 66];
    map.add(`${SRC}a`, 1, 0, 0);
    await pass(9_000);
    expect([...status.bare!.keys()]).toEqual([]);
    expect(status.holed).toEqual([true]);
  });

  it("only stands in for a finer one: it isn't asked for, and the finer one is", async () => {
    map.answer = (_, t) => (t === "2/1/1" || t === "1/0/0" ? 503 : 200);
    await start();
    map.add(`${SRC}a`, 1, 0, 0);
    await pass(4_000);
    expect(again()).toEqual(["a 1/0/0", "a 2/1/1"]);
    expect(status.holed).toEqual([true]);
  });

  it("isn't forgotten when this file, too, was hard to get over that line", async () => {
    file.gone = true;
    // (Of several that ask at once for a file a test stands in for, some get the real one.)
    map.takes = -1;
    let bad = ["a 2/1/1", "a 2/1/2", "b 2/2/1"];
    map.answer = (f, t) => (bad.includes(`${f} ${t}`) ? 503 : 200);
    await start([frame("a"), frame("b")], 1);
    await pass(20_000);
    expect(status).toMatchObject({ holed: [true, true] });
    expect(again()).toEqual([]);
    file.gone = false;
    // Much later one more fails, and the file comes with it.
    bad = ["b 1/1/1"];
    map.add(`${SRC}b`, 1, 1, 1);
    await pass(1);
    bad = [];
    await pass(4_000);
    expect([...new Set(again())].sort()).toEqual(expect.arrayContaining(["a 2/1/1", "a 2/1/2", "b 2/2/1"]));
    expect(status.holed[0]).toBe(false);
  });

  it("asks for this file again with the next list, also when no tile fails any more", async () => {
    file.gone = true;
    map.takes = -1;
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    await start();
    map.answer = () => 200;
    map.takes = 0;
    file.gone = false;
    await pass(60_000);
    expect(status).toMatchObject({ ready: [true], holed: [true] });
    // The one on screen isn't taken out for a part that's missing.
    loop.sync([frame("a"), frame("b")]);
    map.fire("render", {});
    await pass(5_000);
    expect(map.asked.filter((x) => x === "a 2/1/1")).toHaveLength(2);
    expect(status.holed[0]).toBe(false);
  });

  it("goes on as if there were no such file while it can't be had: failed frames are taken anew with the next list", async () => {
    file.gone = true;
    // (Of several that ask at once for a file a test stands in for, some get the real one.)
    map.takes = -1;
    map.answer = () => 503;
    await start([frame("a"), frame("b")], 1);
    await pass(60_000);
    expect(map.asked).toHaveLength(8);
    expect(status).toMatchObject({ failed: [false, true], holed: [true, true] });
    map.answer = () => 200;
    loop.sync([frame("a"), frame("b"), frame("c")]);
    loop.show(2);
    for (let i = 0; i < 6; i++) {
      map.fire("render", {});
      await pass(3_000);
    }
    expect(status).toMatchObject({ failed: [false, false, false], holed: [false, false, false] });
    expect(map.asked.filter((x) => x === "a 2/1/1")).toHaveLength(2);
  });

  it("ends with the loop, and leaves nothing waiting that would keep the map", async () => {
    map.answer = () => 503;
    await start();
    map.takes = Infinity;
    await pass(3_100);
    expect(again()).toHaveLength(1);
    loop.destroy();
    await pass(1);
    expect(vi.getTimerCount()).toBe(0);
    await pass(120_000);
    expect(map.asked).toHaveLength(5);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("an empty square", () => {
  it("is told of after some seconds, until it's filled", async () => {
    let busy = true;
    map.answer = (_, t) => (busy && t === "2/1/1" ? 503 : 200);
    await start();
    await pass(3_000);
    expect([...status.bare!.keys()]).toEqual([]);
    await pass(3_000);
    expect([...status.bare!.keys()]).toEqual(["a"]);
    busy = false;
    await pass(10_000);
    expect([...status.bare!.keys()]).toEqual([]);
  });

  it("of a map with no picture at all: that there's none isn't taken back while more of them are asked for", async () => {
    map.answer = () => 503;
    await start([frame("a"), frame("b")], 1);
    map.fire("render", {});
    await pass(1_000);
    expect(status.pictures).toBe(false);
    map.takes = 4_000;
    for (const f of ["a", "b"]) map.add(`${SRC}${f}`, 3, 1, 1);
    map.fire("sourcedata", {});
    await pass(1_000);
    expect(status.pictures).toBe(false);
    map.takes = 0;
    map.answer = () => 200;
    await pass(60_000);
    expect(status.pictures).toBe(true);
  });

  it("isn't one where a coarser tile stands in, or beyond the view", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    await start();
    await pass(8_000);
    expect([...status.bare!.keys()]).toEqual(["a"]);
    const coarser = map.add(`${SRC}a`, 1, 0, 0);
    await pass(1_100);
    expect([...status.bare!.keys()]).toEqual([]);
    map.style.tileManagers[`${SRC}a`]!.all.delete(coarser.tileID.key);
    await pass(8_000);
    expect([...status.bare!.keys()]).toEqual(["a"]);
    // The map goes east, and the square is out of sight.
    map.view = [10, -80, 180, 80];
    await pass(1_100);
    expect([...status.bare!.keys()]).toEqual([]);
  });

  it("of the next scan is told at once while the trouble lasts", async () => {
    map.answer = (_, t) => (t === "2/1/1" ? 503 : 200);
    await start();
    await pass(8_000);
    loop.sync([frame("a"), frame("b")]);
    loop.show(1);
    map.fire("render", {});
    await pass(1_100);
    expect([...status.bare!.keys()].sort()).toEqual(["a", "b"]);
  });

  it("is told in words that don't call it dry", () => {
    expect(renderToStaticMarkup(createElement(LostNote, { frame: frame("a"), part: true }))).toContain('text=larger]:sr-only">An empty area');
    const says = (f: RadarFrame, part: boolean) => renderToStaticMarkup(createElement(LostNote, { frame: f, part })).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
    expect(says(frame("a"), true)).toBe("Part of the radar picture didn't load. An empty area there doesn't mean it's dry.");
    expect(says(frame("a", { forecast: true }), true)).toBe("Part of the forecast picture didn't load. An empty area there doesn't mean it stays dry.");
    // On a phone under a warning one short line is seen, and all of it read out.
    const led = renderToStaticMarkup(createElement(LostNote, { frame: frame("a"), part: false, led: true }));
    expect(led).toContain('<span aria-hidden="true">Radar pictures missing</span><span class="sr-only">The radar pictures couldn');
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
  for (const name of ["_loadTile", "_inViewTiles", "getAllTiles", "getTileById", "tileManagers", "overscaledZ", "uid"]) expect(built).toContain(name);
});
