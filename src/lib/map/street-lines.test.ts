import { createExpression, featureFilter, latest, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { FAMILIES } from "../radar/products";
import { HAZARD_COLORS } from "../alerts";
import { warningLayers } from "@/components/map/layers/warnings-style";
import { casingFor } from "../map-mark-colors";
import { apart, rgb as bytes, type Rgb } from "../radar/eyes.fixture";
import type { BaseLayer } from "./style";
import { streetKinds, streetLines, type StreetKind } from "./street-lines";

const PROTOMAPS: BaseLayer[] = [
  { id: "background", type: "background" },
  { id: "water", type: "fill", source: "protomaps", "source-layer": "water" },
  { id: "road_mot_fill", type: "line", source: "protomaps", "source-layer": "roads" },
  { id: "building", type: "fill", source: "protomaps", "source-layer": "buildings" },
];
// MapTiler's styles have a source that only carries the credits, first in the list.
const OPENMAPTILES: BaseLayer[] = [
  { id: "Background", type: "background" },
  { id: "Road", type: "line", source: "maptiler_planet", "source-layer": "transportation" },
  { id: "Building", type: "fill", source: "maptiler_planet", "source-layer": "building" },
];
const ALL: StreetKind[] = ["shore", "county", "house", "small", "main", "far", "state", "highway"];
const shows = { on: true, onAir: false, saveData: false };

/** Which kinds draw a feature at a zoom. */
function drawnAs(base: BaseLayer[], sourceLayer: string, type: 2 | 3, properties: Record<string, string | number | boolean>, zoom: number): string[] {
  return streetLines(base, ALL, "dark")
    .filter((l) => l.id.endsWith("-line") && l["source-layer"] === sourceLayer && l.minzoom <= zoom && zoom < (l.maxzoom ?? 99))
    .filter((l) => featureFilter(l.filter as never, "filter").filter({ zoom } as never, { type, properties } as never))
    .map((l) => l.id.split("-")[1]!);
}

describe("streetKinds", () => {
  it("draws everything, and nothing when it's switched off", () => {
    expect(streetKinds(shows)).toEqual(ALL);
    expect(streetKinds({ ...shows, on: false })).toEqual([]);
    expect(streetKinds({ ...shows, on: false, onAir: true })).toEqual([]);
  });

  it("leaves small streets and houses out of a video", () => {
    expect(streetKinds({ ...shows, onAir: true })).toEqual(["shore", "county", "main", "state", "highway"]);
  });

  it("leaves county lines out where somebody has them off", () => {
    expect(streetKinds({ ...shows, counties: false })).toEqual(ALL.filter((k) => k !== "county"));
  });

  it("leaves houses out with data saver on, and has them come after the satellite map's last sharp picture", () => {
    expect(streetLines(PROTOMAPS, ["house"], "photo").map((l) => l.minzoom)).toEqual([16.3, 16.3]);
    expect(streetKinds({ ...shows, saveData: true })).toEqual(ALL.filter((k) => k !== "house"));
  });
});

describe("streetLines", () => {
  it.each([["Protomaps", PROTOMAPS], ["OpenMapTiles", OPENMAPTILES]])("are valid layers on %s tiles, from the source the basemap draws its streets from", (_, base) => {
    const source = base[2]!.source!;
    for (const look of ["dark", "light", "streets", "photo"] as const) {
      const layers = streetLines(base, ALL, look);
      expect(layers).toHaveLength(look === "dark" || look === "photo" ? 15 : 14);
      expect(new Set(layers.map((l) => l.source))).toEqual(new Set([source]));
      const style = { version: 8, sources: { [source]: { type: "vector", tiles: ["https://example.com/{z}/{x}/{y}"] } }, layers };
      expect(validateStyleMin(style as never)).toEqual([]);
    }
  });

  it("starts with the coast and the states, then highways, and ends with houses", () => {
    const from = Object.fromEntries(streetLines(PROTOMAPS, ALL, "dark").map((l) => [l.id.split("-")[1], l.minzoom]));
    expect(from).toEqual({ shore: 3, county: 8, state: 3, highway: 5, far: 8, main: 10.5, small: 12.6, house: 15.5 });
  });

  it("puts every edge under every line, and houses under streets", () => {
    expect(streetLines(PROTOMAPS, ALL, "dark").map((l) => l.id)).toEqual([
      "street-shore-line", "street-county-edge", "street-county-line",
      "street-house-edge", "street-small-edge", "street-main-edge", "street-far-edge", "street-state-edge", "street-highway-edge",
      "street-house-line", "street-small-line", "street-main-line", "street-far-line", "street-state-line", "street-highway-line",
    ]);
  });

  it("gives an edge and its line the same shapes, so they are prepared one time", () => {
    const layers = streetLines(PROTOMAPS, ALL, "dark");
    const shape = (id: string) => ({ ...layers.find((l) => l.id === id)!, id: "", paint: {} });
    for (const kind of ALL.filter((k) => k !== "shore" && k !== "county")) expect(shape(`street-${kind}-edge`)).toEqual(shape(`street-${kind}-line`));
  });

  it("is stronger on the light map", () => {
    const [dark, light] = (["dark", "light"] as const).map((l) => streetLines(PROTOMAPS, ["main"], l));
    dark!.forEach((l, i) => expect((light![i]!.paint["line-opacity"] as number[]).at(-1)).toBeGreaterThan((l.paint["line-opacity"] as number[]).at(-1)!));
  });

  /** How a line and its edge come out over a color of the radar, itself drawn at 85% over the land. */
  const over = (look: "dark" | "light" | "streets", kind: StreetKind, rain: string) => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const mix = (top: string, share: number, under: number[]) => rgb(top).map((v, i) => v * share + under[i]! * (1 - share));
    const light = (c: number[]) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const ground = mix(rain, 0.85, rgb({ dark: "#030406", light: "#fafaf8", streets: "#fbf8f3" }[look]));
    const [edge, line] = streetLines(PROTOMAPS, [kind], look).map((l) => [l.paint["line-color"] as string, (Math.max(...(l.paint["line-opacity"] as number[]).slice(3).filter((_, i) => i % 2)))] as const);
    const dark = mix(edge![0], edge![1], ground);
    // The edge lies under its line too.
    const [a, b] = [light(mix(line![0], line![1], dark)), light(dark)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const RAIN = FAMILIES.reflectivity.legend.map((l) => l.color);

  it("can be read over every color of the radar, in every look", () => {
    for (const look of ["dark", "light", "streets"] as const)
      for (const rain of RAIN) {
        expect(over(look, "highway", rain), `highway, ${look}, ${rain}`).toBeGreaterThan(2);
        expect(over(look, "main", rain), `main, ${look}, ${rain}`).toBeGreaterThan(1.7);
        expect(over(look, "small", rain), `small, ${look}, ${rain}`).toBeGreaterThan(1.35);
      }
  });

  it("shows county lines on the dark map over yellow and orange rain too, weaker than a state's", () => {
    for (const rain of ["#fdf802", "#e5bc00", "#fd9500"]) {
      expect(over("dark", "county", rain), rain).toBeGreaterThan(1.3);
      expect(over("dark", "county", rain), rain).toBeLessThan(over("dark", "state", rain));
    }
  });

  it("keeps freeways apart from the gold, orange, red and yellow outlines of warnings, for every eye", () => {
    const mix = (top: Rgb, share: number, under: Rgb) => top.map((v, i) => v * share + under[i]! * (1 - share));
    for (const look of ["dark", "light", "streets"] as const) {
      const line = streetLines(PROTOMAPS, ["highway"], look).at(-1)!.paint;
      const strengths = (line["line-opacity"] as number[]).slice(3).filter((_, i) => i % 2);
      for (const { color, value } of FAMILIES.reflectivity.legend.filter((l) => l.value >= 15 && l.value <= 60))
        // Where it's strong enough to be seen as a line of its own; at 35 to 45 dBZ the rain itself is yellow and orange.
        for (const share of strengths.filter((s) => s > 0.4 || value < 35)) {
          const road = mix(bytes(line["line-color"] as string), share, mix(bytes(color), 0.85, bytes(look === "dark" ? "#030406" : "#fbf8f3")));
          for (const warning of ["Tornado Warning", "Severe Thunderstorm Warning", "High Wind Warning", "Tornado Watch"])
            for (const eyes of ["usual", "protan", "deutan"] as const) expect(apart(road, bytes(HAZARD_COLORS[warning]!), eyes), `${look} ${value} dBZ, ${warning}, ${eyes}`).toBeGreaterThan(17); // The yellow freeway came to 15.
        }
      }
  });

  it("leaves no warning that is as pale as a freeway without a dark edge", () => {
    // A dust storm's outline is all but white to color-blind eyes: only its black edge tells it from a freeway.
    const near = Object.entries(HAZARD_COLORS).filter(([event, color]) => /Warning$/.test(event) && (["usual", "protan", "deutan"] as const).some((eyes) => apart(bytes("#ffffff"), bytes(color), eyes) <= 30));
    expect(near.map(([event]) => event)).toEqual(expect.arrayContaining(["Dust Storm Warning", "Blowing Dust Warning"]));
    for (const [event, color] of near) expect(casingFor(color), event).toBe("#000000");
    const paint = (id: string) => (warningLayers(["x"]).find((l) => l.id === id) as unknown as { paint: Record<string, unknown> }).paint;
    const px = (id: string, zoom: number) => (createExpression(paint(id)["line-width"] as never, latest.paint_line["line-width"] as never).value as { evaluate: (g: unknown, f: unknown) => number }).evaluate({ zoom }, { type: "Polygon", properties: { look: "storm", emergency: 0, quiet: 0 }, geometry: [] });
    for (const zoom of [11, 14]) expect(px("warn-casing", zoom) - px("warn-line", zoom), `zoom ${zoom}`).toBeGreaterThan(2.9);
    expect(paint("warn-casing")["line-opacity"]).toBeGreaterThan(0.9);
  });

  it("tells a freeway from a main road from a side street", () => {
    for (const rain of ["#030406", ...RAIN]) {
      const [highway, main, small] = (["highway", "main", "small"] as const).map((k) => over("dark", k, rain));
      expect(highway! / main!, rain).toBeGreaterThan(1.2);
      expect(main! / small!, rain).toBeGreaterThan(1.1);
    }
    const at = (kind: StreetKind, zoom: number) => {
      const width = streetLines(PROTOMAPS, [kind], "dark").at(-1)!.paint["line-width"] as number[];
      const stops = Array.from({ length: (width.length - 3) / 2 }, (_, i) => [width[3 + 2 * i]!, width[4 + 2 * i]!] as const);
      const i = Math.max(1, stops.findIndex(([z]) => z >= zoom));
      const [[z0, w0], [z1, w1]] = [stops[i - 1]!, stops[i]!];
      return w0 + ((w1 - w0) * (zoom - z0)) / (z1 - z0);
    };
    for (const zoom of [11, 12, 13]) expect(at("highway", zoom) / at("main", zoom), `zoom ${zoom}`).toBeGreaterThan(2);
  });

  it("has the main roads ready from zoom 8, unseen until the map finds no freeway in view", () => {
    const far = streetLines(PROTOMAPS, ALL, "dark").filter((l) => l.id.startsWith("street-far"));
    expect(far.map((l) => l.paint["line-opacity"])).toEqual([0, 0]);
    expect(drawnAs(PROTOMAPS, "roads", 2, { kind: "major_road", kind_detail: "primary" }, 9)).toEqual(["far"]);
    expect(drawnAs(PROTOMAPS, "roads", 2, { kind: "major_road", kind_detail: "secondary" }, 9)).toEqual([]);
    expect(streetKinds({ ...shows, onAir: true })).not.toContain("far");
  });

  it("draws nothing on the plain map that stands in for the basemap", () => {
    expect(streetLines([{ id: "background", type: "background" }], ALL, "light")).toEqual([]);
  });

  it("sorts Protomaps' roads, and leaves out paths, rails and runways", () => {
    const road = (kind: string, kind_detail: string, zoom = 16) => drawnAs(PROTOMAPS, "roads", 2, { kind, kind_detail }, zoom);
    expect(road("highway", "motorway")).toEqual(["highway"]);
    expect(road("major_road", "tertiary")).toEqual(["main"]);
    expect(road("minor_road", "residential")).toEqual(["small"]);
    expect(road("other", "living_street")).toEqual(["small"]);
    expect(road("minor_road", "service")).toEqual(["small"]);
    expect(road("minor_road", "service", 14)).toEqual([]);
    for (const [kind, detail] of [["path", "footway"], ["rail", "rail"], ["aeroway", "runway"], ["ferry", ""]]) expect(road(kind!, detail!)).toEqual([]);
    expect(drawnAs(PROTOMAPS, "buildings", 3, { kind: "building" }, 16)).toEqual(["house"]);
    expect(drawnAs(PROTOMAPS, "buildings", 3, { kind: "building_part" }, 16)).toEqual([]);
  });

  it("draws only the widest highways from afar, and no ramps until they can be told apart", () => {
    const road = (more: Record<string, string | boolean>, zoom: number) => drawnAs(PROTOMAPS, "roads", 2, { kind: "highway", ...more }, zoom);
    expect([4, 5, 7].map((z) => road({ kind_detail: "motorway" }, z))).toEqual([[], ["highway"], ["highway"]]);
    expect([6, 7].map((z) => road({ kind_detail: "trunk" }, z))).toEqual([[], ["highway"]]);
    expect([11, 12].map((z) => road({ kind_detail: "motorway", is_link: true }, z))).toEqual([[], ["highway"]]);
  });

  it("draws the coast of every water but pools, and the lines of countries, states and, closer in, counties", () => {
    for (const kind of ["ocean", "lake", "water"]) expect(drawnAs(PROTOMAPS, "water", 3, { kind }, 6)).toEqual(["shore"]);
    expect(drawnAs(PROTOMAPS, "water", 3, { kind: "swimming_pool" }, 16)).toEqual([]);
    expect(drawnAs(PROTOMAPS, "water", 2, { kind: "river" }, 12)).toEqual([]);
    expect([2, 4, 6].map((kind_detail) => drawnAs(PROTOMAPS, "boundaries", 2, { kind_detail }, 6))).toEqual([["state"], ["state"], []]);
    expect([2, 4, 6].map((kind_detail) => drawnAs(PROTOMAPS, "boundaries", 2, { kind_detail }, 8))).toEqual([["state"], ["state"], ["county"]]);
  });

  it("sorts OpenMapTiles' roads the same way", () => {
    const road = (cls: string, zoom = 16) => drawnAs(OPENMAPTILES, "transportation", 2, { class: cls }, zoom);
    expect(road("motorway")).toEqual(["highway"]);
    for (const c of ["trunk", "primary", "secondary", "tertiary"]) expect(road(c)).toEqual(["main"]);
    expect(road("minor")).toEqual(["small"]);
    expect(road("service", 14)).toEqual([]);
    for (const c of ["path", "rail", "ferry"]) expect(road(c)).toEqual([]);
    // A pier is an area.
    expect(drawnAs(OPENMAPTILES, "transportation", 3, { class: "minor" }, 16)).toEqual([]);
    expect(drawnAs(OPENMAPTILES, "building", 3, {}, 16)).toEqual(["house"]);
  });
});
