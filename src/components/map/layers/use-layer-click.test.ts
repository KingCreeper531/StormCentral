import type { Map as MlMap } from "maplibre-gl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { boxAround, claimClicks, skyline, useLayerClick as layerClick } from "./use-layer-click";

const page = vi.hoisted(() => ({ map: null as unknown }));
vi.mock("../map-context", () => ({ mapAlive: (m: unknown) => !!m, useMapContext: () => ({ map: page.map }) }));
// The hook as a page runs it: each effect once, right away.
vi.mock("react", async (real) => ({ ...(await real<object>()), useRef: (current: unknown) => ({ current }), useEffect: (f: () => void) => void f() }));

type Listener = (e: Record<string, unknown>) => void;

/** A map with these layers, bottom to top, and a mark of each under the pointer unless it's in `hidden`. It hands out clicks the way MapLibre does. */
class FakeMap {
  hidden: string[] = [];
  private any: Listener[] = [];
  private byLayer: { id: string; f: Listener }[] = [];
  constructor(readonly layers: string[]) {}
  on(type: string, a: string | Listener, b?: Listener) {
    if (type !== "click") return;
    if (typeof a === "string") this.byLayer.push({ id: a, f: b! });
    else this.any.push(a);
  }
  off() {}
  getLayer = (id: string) => (this.layers.includes(id) ? { id } : undefined);
  getCanvas = () => ({ style: {} });
  queryRenderedFeatures = (_: unknown, { layers }: { layers: string[] }) => [...this.layers].reverse().filter((id) => layers.includes(id) && !this.hidden.includes(id)).map((id) => ({ layer: { id }, properties: { id } }));
  click() {
    const e: Record<string, unknown> = { target: this, point: { x: 5, y: 5 } };
    for (const { id, f } of this.byLayer) {
      const features = this.queryRenderedFeatures(null, { layers: [id] });
      if (features.length) f({ ...e, features });
    }
    for (const f of this.any) f(e);
  }
}

describe("a click on marks that lie on top of each other", () => {
  let map: FakeMap;
  let opened: string[];
  const answer = (id: string, more?: () => boolean) => layerClick([id], (e) => (opened.push(String(e.features?.[0]?.properties?.id)), more?.()));
  beforeEach(() => {
    opened = [];
    page.map = map = new FakeMap(["warn-fill", "cell-dot", "tvs-mark"]);
  });

  it("opens the topmost one, whichever layer was switched on last", () => {
    answer("tvs-mark");
    answer("warn-fill");
    // Storm cells switched on in Layers while the map is open.
    answer("cell-dot");
    map.click();
    expect(opened).toEqual(["tvs-mark"]);
  });

  it("opens nothing on the sky of a map tilted down to the horizon, and right under that looks at no box that reaches into it", () => {
    answer("warn-fill");
    // MapLibre finds a warning in a box around y = 5 that crosses the horizon, though it lies elsewhere.
    skyline.set(map as unknown as MlMap, () => 58);
    map.click();
    expect(opened).toEqual([]);
    expect(boxAround(map as unknown as MlMap, { x: 100, y: 62 }, 14)).toEqual([[86, 58], [114, 76]]);
    expect(boxAround(map as unknown as MlMap, { x: 100, y: 57 }, 14)).toBeNull();
    // Without a horizon it's all of the box.
    skyline.set(map as unknown as MlMap, () => 0);
    expect(boxAround(map as unknown as MlMap, { x: 100, y: 5 }, 14)).toEqual([[86, -9], [114, 19]]);
    map.click();
    expect(opened).toEqual(["warn-fill"]);
  });
  it("opens what is there when there's no mark on top", () => {
    answer("tvs-mark");
    answer("warn-fill");
    map.hidden = ["tvs-mark"];
    map.click();
    expect(opened).toEqual(["warn-fill"]);
  });

  it("goes on to what's under a mark that leaves it the click", () => {
    answer("cell-dot", () => false);
    answer("warn-fill");
    map.hidden = ["tvs-mark"];
    map.click();
    expect(opened).toEqual(["cell-dot", "warn-fill"]);
  });

  it("opens nothing while the measuring tool has the clicks", () => {
    answer("tvs-mark");
    claimClicks(map as unknown as MlMap, true);
    map.click();
    expect(opened).toEqual([]);
    claimClicks(map as unknown as MlMap, false);
    map.click();
    expect(opened).toEqual(["tvs-mark"]);
  });
});

describe("a press beside a storm's warning", () => {
  /** Layers with a mark each so far (px) from the press, straight to the right; a warning's edge lies there and its area beyond. */
  function press(marks: Record<string, { at: number; reach?: number; old?: boolean; look?: string }>) {
    const opened: string[] = [];
    const listeners: Listener[] = [];
    const found = (id: string, r: number) => marks[id]!.at - r <= (marks[id]!.reach ?? 0);
    const map = {
      on: (type: string, f: unknown) => type === "click" && typeof f === "function" && listeners.push(f as Listener),
      off: () => {},
      getLayer: (id: string) => id in marks && { id },
      getCanvas: () => ({ style: {} }),
      project: ([x]: [number, number]) => ({ x, y: 100 }),
      queryRenderedFeatures: (where: { x: number } | [[number, number], [number, number]], { layers }: { layers: string[] }) => {
        const r = Array.isArray(where) ? (where[1][0] - where[0][0]) / 2 : 0;
        return Object.keys(marks).filter((id) => layers.includes(id) && found(id, r)).map((id) => ({ layer: { id }, geometry: { type: "Point", coordinates: [100 + marks[id]!.at, 0] }, properties: { id, old: marks[id]!.old, look: marks[id]!.look ?? "storm" } }));
      },
    };
    page.map = map;
    for (const id of Object.keys(marks)) layerClick([id], (e) => void opened.push(String(e.features?.[0]?.properties?.id)));
    for (const f of listeners) f({ target: map, point: { x: 100, y: 100 } });
    return opened;
  }

  it("opens the warning, not the edge of an old report", () => {
    expect(press({ "lsr-tile": { at: 16, reach: 18, old: true }, "warn-fill": { at: 20 } })).toEqual(["warn-fill"]);
    expect(press({ "lsr-tile": { at: 16, reach: 18, old: true }, "cell-dot": { at: 12 } })).toEqual(["cell-dot"]);
  });
  it("opens the report when it's pressed itself, is new, or no storm is near", () => {
    expect(press({ "lsr-tile": { at: 5, reach: 18, old: true }, "warn-fill": { at: 4 } })).toEqual(["lsr-tile"]);
    expect(press({ "lsr-tile": { at: 16, reach: 18, old: false }, "warn-fill": { at: 4 } })).toEqual(["lsr-tile"]);
    expect(press({ "lsr-tile": { at: 16, reach: 18, old: true }, "warn-fill": { at: 40 } })).toEqual(["lsr-tile"]);
  });
  it("leaves the report to the wash of a watch", () => {
    expect(press({ "lsr-tile": { at: 16, reach: 18, old: true }, "warn-fill": { at: 0, look: "area" } })).toEqual(["lsr-tile"]);
  });
  it("opens what's a finger's width away where nothing else is", () => {
    expect(press({ "warn-fill": { at: 12 } })).toEqual(["warn-fill"]);
    expect(press({ "warn-fill": { at: 20 } })).toEqual([]);
    expect(press({ "warn-fill": { at: 12, look: "area" } })).toEqual([]);
  });
});
