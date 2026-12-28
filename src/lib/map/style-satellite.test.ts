import { describe, expect, it } from "vitest";
import { basemapOps, DEFAULT_MAP_STYLE, thenCloseIn, thinCloseIn, type BaseLayer, type MapStyle } from "./style";

const road = (id: string, minzoom: number, color: unknown, extra: Record<string, unknown> = {}): BaseLayer => ({ id, type: "line", "source-layer": "roads", minzoom, paint: { "line-color": color, "line-width": { stops: [[11, 1], [14, 4], [16, 8]] }, ...extra } });
const LAYERS: BaseLayer[] = [
  { id: "background", type: "background" },
  { id: "waterway", type: "line", "source-layer": "water", paint: { "line-color": "#223" } },
  road("road_minor_case", 13, { stops: [[13, "#111111"], [16, "#222222"]] }),
  road("road_mot_case_noramp", 5, { stops: [[5, "#1a1a1a"], [12, "#232323"]] }, { "line-opacity": { stops: [[6, 0.5], [7, 1]] } }),
  road("road_minor_fill", 15, "#333333"),
  road("road_mot_fill_noramp", 10, "#494949", { "line-opacity": 1 }),
];
const ops = (style: Partial<MapStyle> = {}, satellite = true) => Object.fromEntries(basemapOps(LAYERS, { ...DEFAULT_MAP_STYLE, ...style }, { dark: true, satellite }).map((o) => [o.id, o]));
const stops = (v: unknown) => (v as { stops: [number, unknown][] }).stops;
/** The value from zoom `z` on (between two stops: the one before). */
const at = (v: unknown, z: number) => stops(v).filter(([s]) => s <= z).at(-1)?.[1];

describe("roads over the satellite map", () => {
  it("stay as they are until zoom 12, then become thin white lines one can see through", () => {
    const { paint } = ops().road_mot_fill_noramp!;
    expect(stops(paint["line-color"])).toEqual([[12, "#494949"], [13.5, "#ffffff"]]);
    expect(stops(paint["line-opacity"])).toEqual([[12, 1], [13.5, 0.3], [16.3, 0.3], [17, 0.66]]);
    expect(stops(paint["line-width"])).toEqual([[11, 1], [14, 2], [16, 4]]);
    expect(at(ops().road_minor_fill!.paint["line-opacity"], 16)).toBe(0.18);
  });

  it("lose their outline where the fill is drawn, and a street that is only an outline keeps it until then", () => {
    const own = ops();
    expect(stops(own.road_mot_case_noramp!.paint["line-opacity"])).toEqual([[6, 0.5], [7, 1], [12, 1], [13.5, 0]]);
    const street = own.road_minor_case!.paint["line-opacity"];
    expect(at(street, 14)).toBe(0.18);
    expect(at(street, 15)).toBe(0);
  });

  it("keep the color somebody picked, and stay off when they are off", () => {
    const { paint } = ops({ roadColor: "#facc15" }).road_mot_fill_noramp!;
    expect(at(paint["line-color"], 15)).toBe("#facc15");
    expect(at(paint["line-opacity"], 15)).toBeGreaterThan(0.3);
    expect(ops({ roads: "off" }).road_mot_fill_noramp!.layout.visibility).toBe("none");
    expect(ops({ roads: "major" }).road_minor_fill!.layout.visibility).toBe("none");
  });

  it("go back to the basemap's own when the satellite map is switched off", () => {
    const back = ops({}, false);
    for (const l of LAYERS.filter((l) => l.type === "line"))
      for (const prop of ["line-color", "line-opacity", "line-width"]) if (prop in ops()[l.id]!.paint) expect([l.id, prop, back[l.id]!.paint[prop]]).toEqual([l.id, prop, l.paint?.[prop]]);
    // Everything the satellite map sets is set again without it.
    for (const [id, o] of Object.entries(ops())) expect(Object.keys(back[id]!.paint)).toEqual(expect.arrayContaining(Object.keys(o.paint)));
  });
});

it("a river's line gives way to the river in the picture, unless its color was picked", () => {
  expect(at(ops().waterway!.paint["line-opacity"], 14)).toBe(0);
  expect(ops({ water: "#0b1d33" }).waterway!.paint["line-opacity"]).toBeUndefined();
});

describe("thenCloseIn", () => {
  it("cuts any kind of value at zoom 12", () => {
    expect(thenCloseIn(undefined, 1, [[13.5, 0.3]])).toEqual({ stops: [[12, 1], [13.5, 0.3]] });
    // MapTiler's styles use expressions.
    expect(thenCloseIn(["interpolate", ["linear"], ["zoom"], 5, 0.2, 10, 1, 16, 0.9], 1, [[13.5, 0.3]])).toEqual(["interpolate", ["linear"], ["zoom"], 5, 0.2, 10, 1, 12, 1, 13.5, 0.3]);
    expect(thenCloseIn(["interpolate", ["linear"], ["zoom"], 13, "#aaa", 16, "#bbb"], "#000", [[13.5, "#fff"]])).toEqual(["interpolate", ["linear"], ["zoom"], 11, "#aaa", 12, "#aaa", 13.5, "#fff"]);
    expect(thenCloseIn(["match", ["get", "class"], "motorway", "#a00", "#ccc"], "#000", [[13.5, "#fff"]])).toEqual(["interpolate", ["linear"], ["zoom"], 12, ["match", ["get", "class"], "motorway", "#a00", "#ccc"], 13.5, "#fff"]);
  });
  it("leaves alone what it can't cut", () => {
    expect(thenCloseIn(["step", ["zoom"], "#aaa", 9, "#bbb"], "#000", [[13.5, "#fff"]])).toBeUndefined();
    expect(thenCloseIn({ property: "class", stops: [["a", "#fff"]] }, "#000", [[13.5, "#fff"]])).toBeUndefined();
  });
});

describe("thinCloseIn", () => {
  it("thins a width past zoom 12 only", () => {
    expect(thinCloseIn(["interpolate", ["exponential", 1.4], ["zoom"], 8, 1, 12, 2, 16, 10], 0.5)).toEqual(["interpolate", ["exponential", 1.4], ["zoom"], 8, 1, 12, 2, 16, 5]);
    expect(thinCloseIn(undefined, 0.5)).toBeUndefined();
    expect(thinCloseIn(2, 0.5)).toBe(2);
  });
});

it("a street's name covers the line that runs under it, on every ground, and is the basemap's own again without the lines", () => {
  const name: BaseLayer = { id: "roadname_major", type: "symbol", "source-layer": "roads", paint: { "text-color": "#444", "text-halo-width": 1 } };
  const paint = (streetLines: boolean, dark: boolean, satellite: boolean) => basemapOps([name], { ...DEFAULT_MAP_STYLE, streetLines }, { dark, satellite })[0]!.paint;
  for (const [dark, satellite] of [[true, false], [false, false], [true, true]] as const) expect(paint(true, dark, satellite)["text-halo-width"]).toBe(2);
  expect(paint(false, true, false)).toMatchObject({ "text-color": "#444", "text-halo-width": 1 });
});

it("a district's small name gets a street name's strong edge on a photo, a city's keeps its own, and off the photo both are the basemap's", () => {
  const names: BaseLayer[] = ["place_suburb", "place_city"].map((id) => ({ id, type: "symbol", source: "protomaps", "source-layer": "places", paint: { "text-color": "#444", "text-halo-width": 1 } }));
  const paint = (satellite: boolean) => basemapOps(names, DEFAULT_MAP_STYLE, { dark: true, satellite }).map((o) => o.paint);
  expect(paint(true).map((p) => [p["text-color"], p["text-halo-width"]])).toEqual([["#ffffff", 2], ["#ffffff", 1.2]]);
  expect(paint(false).map((p) => [p["text-color"], p["text-halo-width"]])).toEqual([["#444", 1], ["#444", 1]]);
});
