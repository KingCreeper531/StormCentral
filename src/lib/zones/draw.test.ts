import type { Feature } from "geojson";
import { afterEach, describe, expect, it, vi } from "vitest";
import { warningFeatures } from "@/components/map/layers/warnings-style";
import type { WeatherAlert } from "../api/types";
import { geometryContains, type PolygonalGeometry } from "../geo";
import { coverageOf } from "../opening";
import type { Shapes } from "./format";
import { thePainter } from "./painter";
import { setParts, together } from "./parts";
import { outlineOf } from "./format";
import "./draw";

/** Three squares in a row, 0–1, 1–2 and 2–3 degrees; zones 1, 2 and 3, and 9 is the first two. */
const shapes: Shapes = {
  scale: 1,
  lines: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[1, 0], [1, 1]], [[1, 1], [2, 1]], [[2, 1], [2, 0]], [[2, 0], [1, 0]], [[2, 1], [3, 1], [3, 0], [2, 0]]],
  cells: [{ ids: [10], edge: [0, 3] }, { ids: [11], edge: [2, 4, 6, 8] }, { ids: [12], edge: [10, 7] }],
  zones: new Map([[1, [0]], [2, [1]], [3, [2]], [9, [0, 1]]]),
};
const files = new Map([1, 2, 3, 9].map((z) => [z, `/zones/x/${z}.bin`]));
const base = { source: "nws", tags: [], color: "#123456", area: true } as const;
const alert = (event: string, zones: number[], rank: number, rest: PolygonalGeometry | null = null): WeatherAlert => {
  const a = { ...base, id: event, event, rank, category: "advisory", geometry: together([...zones.map((z) => outlineOf(shapes, shapes.zones.get(z)!)), rest]) } as unknown as WeatherAlert;
  setParts(a, { build: "x", zones, rest }, { shapes, files });
  return a;
};
const square = (x: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [[[x, 5], [x + 1, 5], [x + 1, 6], [x, 5]]] });
const of = (features: Feature[], look: string) => features.filter((f) => f.properties!.look === look);
const washedBy = (features: Feature[], lon: number, lat = 0.5) => of(features, "wash").filter((f) => geometryContains(f.geometry as PolygonalGeometry, { lon, lat })).map((f) => (f.properties!.id as string).slice(2));

describe("area alerts on the map", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("wash each place once, in the most serious one's color, and leave none unwashed", () => {
    const { features } = warningFeatures([alert("Wind Advisory", [1, 2, 3], 14), alert("Winter Storm Warning", [2], 50), alert("Flood Watch", [9], 24)]);
    expect([0.5, 1.5, 2.5].map((x) => washedBy(features, x))).toEqual([["Flood Watch"], ["Winter Storm Warning"], ["Wind Advisory"]]);
  });

  it("say whether a place is in them, and nothing right at a border that's only rough", () => {
    const a = alert("Wind Advisory", [1], 14, square(5));
    const at = (lon: number, lat = 0.5, applies = false) => coverageOf(a, { lat, lon }, applies);
    expect([at(0.5), at(1.5), at(5.8, 5.2), at(1.005), at(0.995), at(1.02), at(0.98)]).toEqual(["area", "outside", "area", "unknown", "unknown", "outside", "area"]);
    expect(at(1.005, 0.5, true)).toBe("area"); // one of the place's own is never doubted
  });

  it("go by the weather service's order where two have the same rank", () => {
    for (const list of [["Gale Warning", "Storm Warning"], ["Storm Warning", "Gale Warning"]]) {
      const { features } = warningFeatures(list.map((e) => alert(e, [1], 6)));
      expect(washedBy(features, 0.5)).toEqual(["Storm Warning"]);
      const order = Object.fromEntries(of(features, "edge").map((f) => [f.properties!.id, f.properties!.order as number]));
      expect(order["e:Storm Warning"]).toBeGreaterThan(order["e:Gale Warning"]!);
    }
  });

  it("have each border once, and take taps by their whole outline", () => {
    const { features } = warningFeatures([alert("Wind Advisory", [1, 2], 14)]);
    const [edge] = of(features, "edge");
    const lines = (edge!.geometry as unknown as { coordinates: number[][][] }).coordinates;
    expect(lines).toHaveLength(5); // the two squares' outsides, and what's between them, once
    const [held] = of(features, "held");
    expect(held!.properties!.id).toBe("Wind Advisory");
    for (const x of [0.5, 1.5]) expect(geometryContains(held!.geometry as PolygonalGeometry, { lon: x, lat: 0.5 })).toBe(true);
  });

  it("draw what is no zone as it is, and the very same outline of two alerts with one wash", () => {
    const plain = (id: string, rank: number) => ({ ...base, id, event: id, rank, category: "warning", source: "eccc", geometry: square(7) }) as unknown as WeatherAlert;
    const { features } = warningFeatures([plain("one", 20), plain("two", 30), alert("Flood Watch", [1], 24, square(9))]);
    expect(washedBy(features, 7.6, 5.4)).toEqual(["two"]);
    expect(washedBy(features, 9.6, 5.4)).toEqual(["Flood Watch"]);
    expect(of(features, "edge")).toHaveLength(3);
  });

  it("leave a storm's outline, and every other look, exactly as it was", () => {
    const storm = { ...base, id: "t", event: "Tornado Warning", rank: 90, area: false, category: "warning", geometry: square(1) } as unknown as WeatherAlert;
    const { features } = warningFeatures([storm, alert("Flood Watch", [1], 24)]);
    const last = features.at(-1)!;
    expect(last.properties).toMatchObject({ id: "t", look: "storm" });
    expect(last.geometry).toBe(storm.geometry);
  });

  it("stay the same objects while nothing about them changes, so the map isn't handed them again", () => {
    const list = [alert("Wind Advisory", [1, 2], 14), alert("Flood Watch", [2], 24)];
    const [a, b] = [warningFeatures(list), warningFeatures([...list, alert("Freeze Watch", [3], 20)])];
    for (const f of a.features) expect(b.features.find((g) => g.properties!.id === f.properties!.id)!.geometry).toBe(f.geometry);
  });

  it("keep the country's shapes when those for close up can't be had, and ask for what's in view only", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (asked.push(url), new Response("", { status: 404 })));
    const listeners: (() => void)[] = [];
    let zoom = 6;
    const map = { getZoom: () => zoom, getBounds: () => ({ getWest: () => 0.2, getEast: () => 0.4, getSouth: () => 0.2, getNorth: () => 0.4 }), on: (_: string, l: () => void) => listeners.push(l), off: () => {} };
    const list = [alert("Wind Advisory", [1, 2, 3], 14)];
    const stop = thePainter()!.watch(map as never, list);
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toEqual([]);
    zoom = 9;
    listeners.forEach((l) => l());
    await new Promise((r) => setTimeout(r, 5));
    expect(asked).toEqual(["/zones/x/1.bin"]);
    expect(washedBy(warningFeatures(list).features, 0.5)).toEqual(["Wind Advisory"]);
    stop();
  });
});
