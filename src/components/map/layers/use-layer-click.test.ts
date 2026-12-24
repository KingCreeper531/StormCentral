import type { Map as MlMap } from "maplibre-gl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimClicks, useLayerClick as layerClick } from "./use-layer-click";

const page = vi.hoisted(() => ({ map: null as unknown }));
vi.mock("../map-view", () => ({ mapAlive: (m: unknown) => !!m, useMapContext: () => ({ map: page.map }) }));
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
