import type { Feature } from "geojson";
import { afterEach, describe, expect, it, vi } from "vitest";
import { floodFeatures } from "@/components/map/layers/flood-ticks";
import { warningFeatures } from "@/components/map/layers/warnings-style";
import { alertCategory, baseRank, HAZARD_COLORS } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { geometryContains, type PolygonalGeometry } from "../geo";
import { canadaRank } from "../canada-advice";
import { coverageOf } from "../opening";
import { type Shapes, writer, writeShapes } from "./format";
import { onPaint, thePainter } from "./painter";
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
    const at = (lon: number, lat = 0.5, applies = false) => coverageOf(a, { lat, lon }, applies, thePainter()!.holds(a, { lat, lon }));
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

  it("never leave an order or an emergency under the weather on the same ground, nor a warning under a watch", () => {
    const real = (event: string, more = {}) => Object.assign(alert(event, [1], baseRank(event)), { category: alertCategory(event) }, more);
    const first = (...list: WeatherAlert[]) => {
      const { features } = warningFeatures(list);
      const top = (look: string) => of(features, look).sort((a, b) => b.properties!.order - a.properties!.order)[0]!.properties!.id.replace(/^[we]:/, "");
      expect([top("edge"), top("held")]).toEqual([top("wash"), top("wash")]);
      expect(washedBy(features, 0.5)).toHaveLength(1);
      expect(Math.max(...features.map((f) => f.properties!.order as number))).toBeLessThan(10_000); // under every storm's outline
      return top("wash");
    };
    const weather = ["Hurricane Warning", "Blizzard Warning", "High Wind Warning", "Red Flag Warning", "Tornado Watch", "Wind Advisory"].map((e) => real(e));
    for (const e of ["Evacuation Immediate", "Shelter In Place Warning", "Civil Emergency Message", "Civil Danger Warning", "Nuclear Power Plant Warning", "Radiological Hazard Warning", "Hazardous Materials Warning", "Law Enforcement Warning", "Fire Warning", "Local Area Emergency", "911 Telephone Outage", "Dam Break Emergency"])
      expect(first(...weather, real(e)), e).toBe(e);
    expect(first(...weather, real("Flash Flood Statement", { tags: ["FLASH FLOOD EMERGENCY"] }))).toBe("Flash Flood Statement");
    expect(first(real("Storm Watch"), real("Hazardous Seas Warning"))).toBe("Hazardous Seas Warning");
    const watches = Object.keys(HAZARD_COLORS).filter((e) => e.endsWith(" Watch") && !/^(Tornado|Severe Thunderstorm)/.test(e));
    expect(watches.length).toBeGreaterThan(20);
    for (const w of watches) for (const e of ["Gale Warning", "Coastal Flood Warning", "Freeze Warning"]) expect(first(real(w), real(e)), w).toBe(e);
    expect(first(real("Gale Warning"), real("Tornado Watch"))).toBe("Tornado Watch");
  });

  it("have each border once, and take taps by their whole outline", () => {
    const { features } = warningFeatures([alert("Wind Advisory", [1, 2], 14)]);
    const [edge] = of(features, "edge");
    const lines = (edge!.geometry as unknown as { coordinates: number[][][] }).coordinates;
    expect(lines).toHaveLength(4); // the two squares' outsides, and not what's between them
    const [held] = of(features, "held");
    expect(held!.properties!.id).toBe("Wind Advisory");
    for (const x of [0.5, 1.5]) expect(geometryContains(held!.geometry as PolygonalGeometry, { lon: x, lat: 0.5 })).toBe(true);
  });

  it("have one outer edge also where the finer shapes come in two files, each with the border between", async () => {
    // The same two squares, each from a file of its own; the second has the border the other way around.
    const near = [
      { scale: 1, lines: [shapes.lines[0]!, shapes.lines[1]!], cells: [{ ids: [10], edge: [0, 3] }], zones: new Map([[1, [0]]]) },
      { scale: 1, lines: [[[1, 1], [1, 0]], [[1, 1], [2, 1], [2, 0], [1, 0]]], cells: [{ ids: [11], edge: [1, 2] }], zones: new Map([[2, [0]]]) },
    ] as Shapes[];
    vi.stubGlobal("fetch", async (file: string) => {
      const w = writer();
      writeShapes(w, near[file.endsWith("1.bin") ? 0 : 1]!);
      return new Response(new Uint8Array(w.bytes));
    });
    const a = alert("Dust Advisory", [1, 2], 14);
    setParts(a, { build: "y", zones: [1, 2], rest: null }, { shapes, files: new Map([1, 2].map((z) => [z, `/zones/y/${z}.bin`])) });
    const map = { getZoom: () => 9, getBounds: () => ({ getWest: () => 0, getSouth: () => 0, getEast: () => 3, getNorth: () => 1 }), on: () => {}, off: () => {} } ;
    const far = JSON.stringify(warningFeatures([a]));
    const seen = new Promise<void>((done) => onPaint(done));
    thePainter()!.watch(map as never, [a]);
    await seen;
    const { features } = warningFeatures([a]);
    expect(JSON.stringify({ type: "FeatureCollection", features })).not.toBe(far); // the finer files are drawn
    const lines = (of(features, "edge")[0]!.geometry as unknown as { coordinates: number[][][] }).coordinates;
    expect(lines.some((l) => l.length === 2 && l.every(([x]) => x === 1))).toBe(false);
    expect(lines).toHaveLength(2);
    expect(washedBy(features, 0.5)).toEqual(["Dust Advisory"]);
    expect(washedBy(features, 1.5)).toEqual(["Dust Advisory"]);
  });

  it("draw what is no zone as it is, and the very same outline of two alerts with one wash", () => {
    const plain = (id: string, rank: number) => ({ ...base, id, event: id, rank, category: "warning", source: "eccc", geometry: square(7) }) as unknown as WeatherAlert;
    const { features } = warningFeatures([plain("one", 20), plain("two", 30), alert("Flood Watch", [1], 24, square(9))]);
    expect(washedBy(features, 7.6, 5.4)).toEqual(["two"]);
    expect(washedBy(features, 9.6, 5.4)).toEqual(["Flood Watch"]);
    expect(of(features, "edge")).toHaveLength(3);
  });

  it("show the more dangerous of Canada's on the same ground, though its everyday names are in no list of the US", () => {
    const real = (event: string, severity: "Moderate" | "Severe" | "Extreme", x = 7) =>
      ({ ...base, id: event, event, rank: canadaRank(event, "warning", severity, baseRank(event)), category: "warning", source: "eccc", geometry: square(x) }) as unknown as WeatherAlert;
    for (const [worse, milder] of [["Tornado Warning", "Rainfall Warning"], ["Tornado Warning", "Wind Warning"], ["Severe Thunderstorm Warning", "Wind Warning"], ["Blizzard Warning", "Snowfall Warning"]] as const)
      for (const list of [[real(worse, "Severe"), real(milder, "Moderate")], [real(milder, "Moderate"), real(worse, "Severe")]]) {
        const { features } = warningFeatures(list);
        expect(washedBy(features, 7.6, 5.4), `${worse} over ${milder}`).toEqual([worse]);
        const order = Object.fromEntries(of(features, "edge").map((f) => [f.properties!.id, f.properties!.order as number]));
        expect(order[`e:${worse}`]).toBeGreaterThan(order[`e:${milder}`]!);
      }
    // In the US a name nobody knows still comes first.
    expect(washedBy(warningFeatures([alert("Dam Break Emergency", [1], 5), alert("Winter Storm Warning", [1], 50)]).features, 0.5)).toEqual(["Dam Break Emergency"]);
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

  it("stay the same objects also after the map's flash flood ticks were drawn, which are for some of the alerts only", () => {
    const flood = { ...alert("Flash Flood Warning", [], 80), category: "warning", area: false, geometry: { type: "Polygon", coordinates: [[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0]]] } } as unknown as WeatherAlert;
    const list = [alert("Wind Advisory", [1, 2], 14), flood, alert("Flash Flood Warning", [3], 80)];
    const before = warningFeatures(list);
    expect(floodFeatures(list).features.map((f) => f.properties!.look)).toEqual(["storm"]);
    const after = warningFeatures([...list]);
    const areas = before.features.filter((f) => f.properties!.look !== "storm");
    expect(areas.length).toBeGreaterThan(1);
    for (const f of areas) expect(after.features.find((g) => g.properties!.id === f.properties!.id)!.geometry).toBe(f.geometry);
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
