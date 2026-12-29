import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { letGoFar as letGo, placeBefore, viewOf, watchFar, type View } from "./near-tiles";

type Id = [z: number, x: number, y: number];
/** A map over Oklahoma (zoom 6: a tile is 5.6 degrees wide) on a phone, with tiles that have left the view of two sources, the last one last. */
const map = (cached: Id[], view = { west: -100, east: -96, north: 37, south: 33 }) => {
  const kept: Record<string, Id[]> = { a: [...cached], b: [...cached] };
  const manager = (id: string) => ({
    getSource: () => ({ tileSize: 512 }),
    _maxTileCacheSize: null as number | null,
    _outOfViewCache: {
      filter: (keep: (t: object) => boolean) => void (kept[id] = kept[id]!.filter(([z, x, y]) => keep({ tileID: { canonical: { z, x, y } } }))),
      setMaxSize: (n: number) => void (kept[id] = kept[id]!.slice(-n)),
    },
  });
  return {
    kept,
    transform: { width: 412, height: 839 },
    getZoom: () => 6,
    getBounds: () => ({ getWest: () => view.west, getEast: () => view.east, getNorth: () => view.north, getSouth: () => view.south }),
    style: { tileManagers: { a: manager("a"), b: manager("b") } },
  };
};

/** On a map that hasn't been anywhere else. */
const letGoFar = (m: unknown, frames: Parameters<typeof letGo>[1]) => letGo(m, frames, [viewOf(m)].filter((v) => v !== null));

describe("radar tiles that have left the view", () => {
  const [here, beside, farther, vermont, coarse, fine]: Id[] = [[6, 14, 25], [6, 15, 25], [6, 17, 25], [6, 19, 23], [5, 7, 12], [9, 116, 202]];

  it("stay when they're up to a screen away, for a movement back, and go when they're farther", () => {
    const m = map([here!, beside!, farther!, vermont!, coarse!, fine!]);
    letGoFar(m, [{ source: "a", anywhere: false }, { source: "b", anywhere: true }]);
    expect(m.kept.a).toEqual([here, beside, coarse]);
    // The picture on screen finds the town it was in before.
    expect(m.kept.b).toEqual([here, beside, farther, vermont, coarse, fine]);
  });

  it("are two screens full at most, the last ones, wherever they are", () => {
    const row = Array.from({ length: 20 }, (_, i): Id => [6, 14, i]);
    const m = map(row);
    letGoFar(m, [{ source: "b", anywhere: true }]);
    expect(m.kept.b).toEqual(row.slice(-12));
    // MapLibre asks this with each movement.
    expect(m.style.tileManagers.b._maxTileCacheSize).toBe(12);
    expect(m.style.tileManagers.a._maxTileCacheSize).toBeNull();
  });

  it("don't stay on the graphics card as spare textures either", () => {
    let gone = 0;
    const spare = (n: number) => Array.from({ length: n }, () => ({ destroy: () => void gone++ }));
    const painter = { _tileTextures: { 256: spare(4), 512: spare(50) } };
    letGoFar({ ...map([]), painter }, []);
    expect([painter._tileTextures[256].length, painter._tileTextures[512].length, gone]).toEqual([4, 6, 44]);
  });

  it("stay for a view across the date line", () => {
    const m = map([[6, 63, 25], [6, 0, 25], [6, 30, 25]], { west: 177, east: 183, north: 37, south: 33 });
    letGoFar(m, [{ source: "a", anywhere: false }]);
    expect(m.kept.a).toEqual([[6, 63, 25], [6, 0, 25]]);
  });

  it("stay for the place before this one too, and go when they're older than that", () => {
    vi.useFakeTimers();
    try {
      const paradise: Id = [6, 10, 24];
      const on: Record<string, () => void> = {};
      const view = { west: -100, east: -96, north: 37, south: 33 };
      const m = { ...map([here!, vermont!, paradise], view), on: (t: string, f: () => void) => void (on[t] = f), off: () => {} };
      const go = (west: number, south: number) => {
        Object.assign(view, { west, east: west + 4, south, north: south + 4 });
        on.moveend!();
        vi.advanceTimersByTime(2_000);
      };
      watchFar(m, () => [{ id: "a", shown: false }, { id: "b", shown: true }]);
      vi.advanceTimersByTime(2_000);
      m.kept.a = [here!, vermont!, paradise];
      go(-75, 42);
      expect(m.kept.a).toEqual([here, vermont]);
      // To and fro.
      for (const [west, south] of [[-100, 33], [-75, 42], [-74, 42]]) go(west!, south!);
      expect(m.kept.a).toEqual([here, vermont]);
      m.kept.a = [here!, vermont!, paradise];
      go(-123, 38);
      expect(m.kept.a).toEqual([vermont, paradise]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("know the place before through a look at the whole region on the way", () => {
    const at = (x: number, zoom: number): View => ({ zoom, west: x, east: x + 0.8 / 2 ** zoom, north: 0.4, south: 0.4 + 1.6 / 2 ** zoom });
    const [home, moved, wide, storm] = [at(0.23, 7), at(0.232, 7), at(0.2, 3.5), at(0.28, 7)];
    expect(placeBefore([home, moved], moved)).toBeUndefined();
    expect(placeBefore([home, moved], wide)).toBe(moved);
    expect(placeBefore([home, moved, wide], storm)).toBe(moved);
    expect(placeBefore([home, wide, storm], home)).toBe(storm);
  });

  it("are left alone in sources that aren't given, and on a map of another make", () => {
    const m = map([vermont!]);
    letGoFar(m, [{ source: "a", anywhere: false }, { source: "gone", anywhere: false }]);
    expect([m.kept.a, m.kept.b]).toEqual([[], [vermont]]);
    for (const other of [{}, { getBounds: () => undefined }, { ...m, style: undefined }, { ...m, style: { tileManagers: { a: {} } } }]) expect(() => letGoFar(other, [{ source: "a", anywhere: true }])).not.toThrow();
  });

  it("go two seconds after the last movement, but not the newest scan's, and nothing after the end", () => {
    vi.useFakeTimers();
    try {
      const on: Record<string, () => void> = {};
      const m = { ...map([vermont!]), on: (t: string, f: () => void) => void (on[t] = f), off: (t: string) => void delete on[t] };
      let there = true;
      watchFar(m, () => (there ? [{ id: "a", shown: false }, { id: "b", shown: false }, { id: "later", forecast: true, shown: false }] : null));
      on.moveend!();
      vi.advanceTimersByTime(1_500);
      on.movestart!();
      vi.advanceTimersByTime(10_000);
      expect(m.kept.a).toEqual([vermont]);
      on.moveend!();
      vi.advanceTimersByTime(2_000);
      expect([m.kept.a, m.kept.b]).toEqual([[], [vermont]]);
      there = false;
      on.moveend!();
      expect([vi.getTimerCount(), Object.keys(on)]).toEqual([0, []]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("MapLibre still keeps them where this looks", () => {
    const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
    for (const line of ["this._outOfViewCache = new TileCache(", "filter(filterFn) {", "const textures = this._tileTextures[texture.size[0]];", "setMaxSize(max) {", 'typeof this._maxTileCacheSize === "number" ? Math.min(this._maxTileCacheSize, viewDependentMaxSize)', "for (const key in this.data) for (const entry of this.data[key]) if (!filterFn(entry.value)) removed.push(entry);"]) expect(code).toContain(line);
    // The built one has the name too: it isn't shortened.
    expect(readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.mjs", "utf8")).toContain("_outOfViewCache");
  });
});
