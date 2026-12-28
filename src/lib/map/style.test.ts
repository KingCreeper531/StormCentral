import { BUILDINGS_FROM } from "./buildings-3d";
import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { SLOTS } from "@/components/map/map-context";
import CARTO_STYLES from "./__fixtures__/carto-styles.json";
import { streetKinds, streetLines } from "./street-lines";
import { stands, STANDS_FROM, startPitch } from "./stands";
import {
  basemapOps,
  basemapUrl,
  changeCounties,
  countyLineColor,
  DARK_LAND,
  DARK_WATER,
  DEFAULT_MAP_STYLE,
  filterValues,
  insertionPoints,
  isDefaultStyle,
  isPlain,
  layerGroup,
  namesAboveGround,
  normalizeMapStyle,
  placeNamesOfOurOwn,
  plainStyle,
  resolveBasemap,
  scaleSize,
  START_PITCH,
  statesWhenZoomedOut,
  type BaseLayer,
  type MapStyle,
} from "./style";

// A slice of CARTO's dark-matter style as it loads (positron and voyager share the layers).
const CARTO: BaseLayer[] = [
  { id: "background", type: "background", paint: { "background-color": "#0e0e0e" } },
  { id: "landcover", type: "fill", "source-layer": "landcover", paint: { "fill-color": "#111" } },
  { id: "park_national_park", type: "fill", "source-layer": "park", minzoom: 9, filter: ["all", ["==", "class", "national_park"]] },
  { id: "waterway", type: "line", "source-layer": "waterway", paint: { "line-color": "#14141a" } },
  {
    id: "boundary_county",
    type: "line",
    "source-layer": "boundary",
    minzoom: 9,
    filter: ["all", ["==", "admin_level", 6], ["==", "maritime", 0]],
    paint: { "line-color": "#222", "line-width": { base: 1, stops: [[4, 0.4], [10, 1]] } },
  },
  { id: "boundary_state", type: "line", "source-layer": "boundary", minzoom: 4, filter: ["all", ["==", "admin_level", 4], ["==", "maritime", 0]], paint: { "line-color": "#333" } },
  { id: "water", type: "fill", "source-layer": "water", filter: ["all", ["==", "$type", "Polygon"]], paint: { "fill-color": "#1b1b1d" } },
  { id: "road_mot_case_noramp", type: "line", "source-layer": "transportation", filter: ["all", ["==", "class", "motorway"], ["!=", "ramp", 1]], paint: { "line-color": "#000" } },
  { id: "road_mot_fill_noramp", type: "line", "source-layer": "transportation", filter: ["all", ["==", "class", "motorway"], ["!=", "ramp", 1]], paint: { "line-color": "#444" } },
  { id: "road_sec_fill_noramp", type: "line", "source-layer": "transportation", filter: ["all", ["in", "class", "secondary", "tertiary"], ["!has", "brunnel"]], paint: { "line-color": "#2a2a2a" } },
  { id: "rail", type: "line", "source-layer": "transportation", filter: ["all", ["==", "class", "rail"]] },
  { id: "building", type: "fill", "source-layer": "building" },
  { id: "boundary_country_inner", type: "line", "source-layer": "boundary", filter: ["all", ["==", "admin_level", 2], ["==", "maritime", 0]], paint: { "line-color": "#555", "line-width": 1.2 } },
  { id: "watername_lake", type: "symbol", "source-layer": "water_name", layout: { "text-size": 12 } },
  { id: "place_city_r6", type: "symbol", "source-layer": "place", layout: { "text-size": { stops: [[8, 12], [15, 20]] } }, paint: { "text-color": "#888" } },
  { id: "roadname_major", type: "symbol", "source-layer": "transportation_name" },
  { id: "poi_park", type: "symbol", "source-layer": "poi" },
];

const style = (patch: Partial<MapStyle> = {}) => normalizeMapStyle({ ...DEFAULT_MAP_STYLE, ...patch });
const op = (ops: ReturnType<typeof basemapOps>, id: string) => ops.find((o) => o.id === id);

describe("normalizeMapStyle", () => {
  it("fills in defaults and keeps a good style as it is", () => {
    expect(normalizeMapStyle(undefined)).toEqual(DEFAULT_MAP_STYLE);
    const s = style({ basemap: "streets", hillshade: 0.4, roads: "major", water: "#123abc" });
    expect(normalizeMapStyle(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it("clamps numbers and drops anything that isn't a known value or a #rrggbb colour", () => {
    const s = normalizeMapStyle({
      basemap: "neon",
      hillshade: 7,
      exaggeration: -1,
      labelSize: "big",
      roads: "some",
      water: "red",
      land: "#ABCDEF",
      states: { show: "yes", color: "url(x)", width: 99 },
      counties: { show: "everywhere", width: 0.1 },
    });
    expect(s.basemap).toBe("auto");
    expect(s.hillshade).toBe(1);
    expect(s.exaggeration).toBe(1);
    expect(s.labelSize).toBe(1);
    expect(s.roads).toBe("all");
    expect(s.water).toBeNull();
    expect(s.land).toBe("#abcdef");
    expect(s.states).toEqual({ show: true, color: null, width: 3 });
    expect(s.counties).toEqual({ show: "near", color: null, width: 0.5 });
  });

  it("knows the default", () => {
    expect(isDefaultStyle(DEFAULT_MAP_STYLE)).toBe(true);
    expect(isDefaultStyle(style({ buildings: false }))).toBe(false);
  });
});

describe("basemaps", () => {
  it("follows the theme on auto", () => {
    expect(resolveBasemap("auto", "light")).toBe("light");
    expect(resolveBasemap("auto", "dark")).toBe("dark");
    expect(resolveBasemap("streets", "dark")).toBe("streets");
  });

  it("uses CARTO without a key and MapTiler with one", () => {
    expect(basemapUrl("dark")).toBe("https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json");
    expect(basemapUrl("light")).toBe("https://basemaps.cartocdn.com/gl/positron-gl-style/style.json");
    expect(basemapUrl("streets")).toBe("https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json");
    expect(basemapUrl("dark", "k")).toBe("https://api.maptiler.com/maps/dataviz-dark/style.json?key=k");
    expect(basemapUrl("streets", "k")).toBe("https://api.maptiler.com/maps/streets-v2/style.json?key=k");
  });
});

describe("filterValues", () => {
  it("reads legacy filters", () => {
    expect(filterValues(["all", ["==", "admin_level", 4], ["==", "maritime", 0]], "admin_level")).toEqual([4]);
    expect(filterValues(["all", ["in", "class", "secondary", "tertiary"], ["!has", "brunnel"]], "class")).toEqual(["secondary", "tertiary"]);
    expect(filterValues(["all", ["<=", "admin_level", 4]], "admin_level")).toEqual([4]);
  });

  it("reads expression filters, including match and literal lists", () => {
    expect(filterValues(["==", ["get", "admin_level"], 2], "admin_level")).toEqual([2]);
    expect(filterValues(["in", ["get", "class"], ["literal", ["motorway", "trunk"]]], "class")).toEqual(["motorway", "trunk"]);
    expect(filterValues(["match", ["get", "class"], ["primary", "secondary"], true, "minor", false, false], "class")).toEqual(["primary", "secondary"]);
  });

  it("ignores other keys and odd input", () => {
    expect(filterValues(["==", "class", "rail"], "admin_level")).toEqual([]);
    expect(filterValues(undefined, "class")).toEqual([]);
  });
});

describe("layerGroup", () => {
  it("sorts CARTO's layers by what they draw", () => {
    const groups = Object.fromEntries(CARTO.map((l) => [l.id, layerGroup(l)]));
    expect(groups).toEqual({
      background: "land",
      landcover: "landcover",
      park_national_park: "landcover",
      waterway: "waterways",
      boundary_county: "counties",
      boundary_state: "states",
      water: "water",
      road_mot_case_noramp: "roadsMajor",
      road_mot_fill_noramp: "roadsMajor",
      road_sec_fill_noramp: "roadsMinor",
      rail: "roadsMinor",
      building: "buildings",
      boundary_country_inner: "countries",
      watername_lake: "waterLabels",
      place_city_r6: "placeLabels",
      roadname_major: "roadLabels",
      poi_park: "poiLabels",
    });
  });
});

/** CARTO's styles on Protomaps tiles (as served from October 2026): same layer ids, Protomaps' source layers. */
const PROTOMAPS: BaseLayer[] = [
  { id: "background", type: "background" },
  { id: "landcover", type: "fill", "source-layer": "landuse" },
  { id: "road_path_areas", type: "line", "source-layer": "landuse" },
  { id: "waterway", type: "line", "source-layer": "water" },
  { id: "water", type: "fill", "source-layer": "water" },
  { id: "watername_lake", type: "symbol", "source-layer": "water" },
  { id: "boundary_county", type: "line", "source-layer": "boundaries", filter: ["==", ["get", "kind"], "county"] },
  { id: "boundary_state", type: "line", "source-layer": "boundaries", filter: ["==", ["get", "kind_detail"], 4] },
  { id: "boundary_country_inner", type: "line", "source-layer": "boundaries", filter: ["==", ["get", "kind"], "country"] },
  { id: "aeroway-runway", type: "line", "source-layer": "roads", filter: ["all", ["==", ["get", "kind"], "aeroway"]] },
  { id: "tunnel_minor_case", type: "line", "source-layer": "roads", filter: ["!", ["in", ["get", "kind"], ["literal", ["path", "highway", "major_road"]]]] },
  { id: "road_sec_fill_noramp", type: "line", "source-layer": "roads" },
  { id: "road_pri_case_ramp", type: "line", "source-layer": "roads" },
  { id: "bridge_trunk_fill", type: "line", "source-layer": "roads" },
  { id: "road_mot_fill_noramp", type: "line", "source-layer": "roads" },
  { id: "rail", type: "line", "source-layer": "roads" },
  { id: "roadname_minor", type: "symbol", "source-layer": "roads" },
  { id: "building", type: "fill", "source-layer": "buildings" },
  { id: "housenumber", type: "symbol", "source-layer": "buildings" },
  { id: "poi_park", type: "symbol", "source-layer": "pois" },
  { id: "place_town", type: "symbol", "source-layer": "places" },
];

describe("layerGroup on Protomaps tiles", () => {
  it("sorts the same layers by what they draw", () => {
    expect(Object.fromEntries(PROTOMAPS.map((l) => [l.id, layerGroup(l)]))).toEqual({
      background: "land",
      landcover: "landcover",
      road_path_areas: "landcover",
      waterway: "waterways",
      water: "water",
      watername_lake: "waterLabels",
      boundary_county: "counties",
      boundary_state: "states",
      boundary_country_inner: "countries",
      "aeroway-runway": "roadsMinor",
      // A negated list of major kinds is still a minor road.
      tunnel_minor_case: "roadsMinor",
      road_sec_fill_noramp: "roadsMinor",
      road_pri_case_ramp: "roadsMajor",
      bridge_trunk_fill: "roadsMajor",
      road_mot_fill_noramp: "roadsMajor",
      rail: "roadsMinor",
      roadname_minor: "roadLabels",
      building: "buildings",
      housenumber: "poiLabels",
      poi_park: "poiLabels",
      place_town: "placeLabels",
    });
  });

  it("puts the county lines under the same layer as before", () => {
    expect(insertionPoints(PROTOMAPS).counties).toBeDefined();
  });
});

describe("scaleSize", () => {
  it("scales numbers, legacy zoom functions and zoom curves", () => {
    expect(scaleSize(1.2, 2, 1)).toBe(2.4);
    expect(scaleSize({ base: 1.4, stops: [[4, 0.4], [10, 1]] }, 2, 1)).toEqual({ base: 1.4, stops: [[4, 0.8], [10, 2]] });
    expect(scaleSize(["interpolate", ["linear"], ["zoom"], 4, 1, 10, 3], 1.5, 1)).toEqual(["interpolate", ["linear"], ["zoom"], 4, 1.5, 10, 4.5]);
    expect(scaleSize(["step", ["zoom"], 1, 8, 2], 2, 1)).toEqual(["step", ["zoom"], 2, 8, 4]);
  });

  it("uses the default for an unset property and multiplies other expressions", () => {
    expect(scaleSize(undefined, 1.5, 16)).toBe(24);
    expect(scaleSize(["get", "size"], 2, 1)).toEqual(["*", ["get", "size"], 2]);
  });

  it("leaves everything alone at ×1", () => {
    const v = { stops: [[1, 2]] };
    expect(scaleSize(v, 1, 1)).toBe(v);
    expect(scaleSize(undefined, 1, 16)).toBeUndefined();
  });
});

describe("basemapOps", () => {
  it("gives the dark basemap its near-black land and water, and the light one its own colours", () => {
    const dark = basemapOps(CARTO, style(), { dark: true, satellite: false });
    expect(op(dark, "background")!.paint["background-color"]).toBe(DARK_LAND);
    expect(op(dark, "water")!.paint["fill-color"]).toBe(DARK_WATER);
    const light = basemapOps(CARTO, style(), { dark: false, satellite: false });
    expect(op(light, "background")!.paint["background-color"]).toBe("#0e0e0e");
    expect(op(light, "water")!.paint["fill-color"]).toBe("#1b1b1d");
  });

  it("uses the person's colours over both, rivers included", () => {
    const ops = basemapOps(CARTO, style({ water: "#0b1d33", land: "#111827" }), { dark: true, satellite: false });
    expect(op(ops, "water")!.paint["fill-color"]).toBe("#0b1d33");
    expect(op(ops, "waterway")!.paint["line-color"]).toBe("#0b1d33");
    expect(op(ops, "background")!.paint["background-color"]).toBe("#111827");
  });

  it("restyles borders and keeps the basemap's own where nothing is chosen", () => {
    const ops = basemapOps(CARTO, style({ states: { show: true, color: "#ffffff", width: 2 } }), { dark: false, satellite: false });
    expect(op(ops, "boundary_state")!.paint).toEqual({ "line-color": "#ffffff", "line-width": 2 });
    expect(op(ops, "boundary_county")!.paint).toEqual({ "line-color": "#222", "line-width": { base: 1, stops: [[4, 0.4], [10, 1]] } });
    expect(op(ops, "boundary_country_inner")!.paint["line-width"]).toBe(1.2);
  });

  it("hides what's switched off and shows it again from the originals", () => {
    const off = basemapOps(CARTO, style({ roads: "major", counties: { show: "off", color: null, width: 1 }, buildings: false, poiLabels: false }), { dark: false, satellite: false });
    const vis = (ops: ReturnType<typeof basemapOps>, id: string) => op(ops, id)!.layout.visibility;
    expect(vis(off, "road_mot_fill_noramp")).toBe("visible");
    expect(vis(off, "road_sec_fill_noramp")).toBe("none");
    expect(vis(off, "rail")).toBe("none");
    expect(vis(off, "boundary_county")).toBe("none");
    expect(vis(off, "building")).toBe("none");
    expect(vis(off, "poi_park")).toBe("none");
    const on = basemapOps(CARTO, style(), { dark: false, satellite: false });
    for (const id of ["road_sec_fill_noramp", "rail", "boundary_county", "building", "poi_park"]) expect(vis(on, id)).toBe("visible");
    expect(vis(basemapOps(CARTO, style({ roads: "off" }), { dark: false, satellite: false }), "road_mot_fill_noramp")).toBe("none");
  });

  it("colours road fills but not their casings", () => {
    const ops = basemapOps(CARTO, style({ roadColor: "#facc15" }), { dark: false, satellite: false });
    expect(op(ops, "road_mot_fill_noramp")!.paint["line-color"]).toBe("#facc15");
    expect(op(ops, "road_mot_case_noramp")!.paint["line-color"]).toBe("#000");
  });

  it("scales every label", () => {
    const ops = basemapOps(CARTO, style({ labelSize: 1.5 }), { dark: false, satellite: false });
    expect(op(ops, "watername_lake")!.layout["text-size"]).toBe(18);
    expect(op(ops, "place_city_r6")!.layout["text-size"]).toEqual({ stops: [[8, 18], [15, 30]] });
    expect(op(ops, "roadname_major")!.layout["text-size"]).toBe(24);
  });

  it("under the satellite map, hides the area fills and turns labels white, then puts both back", () => {
    const sat = basemapOps(CARTO, style(), { dark: true, satellite: true });
    for (const id of ["landcover", "park_national_park", "water", "building"]) expect(op(sat, id)!.layout.visibility).toBe("none");
    for (const id of ["waterway", "boundary_state", "road_mot_fill_noramp"]) expect(op(sat, id)!.layout.visibility).toBe("visible");
    expect(op(sat, "place_city_r6")!.paint["text-color"]).toBe("#ffffff");
    const plain = basemapOps(CARTO, style(), { dark: true, satellite: false });
    expect(op(plain, "water")!.layout.visibility).toBe("visible");
    expect(op(plain, "place_city_r6")!.paint["text-color"]).toBe("#888");
    expect(op(plain, "place_city_r6")!.paint["text-halo-width"]).toBeUndefined();
  });

  it("keeps a layer the basemap hides itself hidden", () => {
    const layers: BaseLayer[] = [{ id: "x", type: "line", "source-layer": "boundary", filter: ["==", "admin_level", 4], layout: { visibility: "none" } }];
    expect(basemapOps(layers, style(), { dark: false, satellite: false })[0]!.layout.visibility).toBe("none");
  });
});

describe("insertionPoints and county lines", () => {
  it("puts shading under the first basemap line and our counties with the borders, handing over at the basemap's county zoom", () => {
    expect(insertionPoints(CARTO)).toEqual({ hillshade: "waterway", counties: "boundary_state", countyMinzoom: 9 });
    expect(insertionPoints([{ id: "roads", type: "line" }])).toMatchObject({ counties: undefined, countyMinzoom: 9 });
    // On the plain stand-in for a basemap that can't be reached, ours are the only lines: they stay.
    expect(isPlain(plainStyle(true).layers)).toBe(true);
    expect(isPlain(CARTO)).toBe(false);
    expect(insertionPoints(plainStyle(true).layers)).toEqual({ hillshade: undefined, counties: undefined, countyMinzoom: 24 });
  });

  it("draws our county lines in the person's colour, else the basemap's", () => {
    expect(countyLineColor(CARTO, style(), true)).toBe("#222");
    expect(countyLineColor(CARTO, style({ counties: { show: "always", color: "#facc15", width: 1 } }), true)).toBe("#facc15");
    expect(countyLineColor([], style(), false)).toBe("#a3acb9");
  });
});

/** The lines of CARTO's dark-matter style as served in December 2026 that the settings must reach. */
const STATE_FILTER = ["any", ["all", ["==", ["get", "kind_detail"], 4], [">=", ["zoom"], 6]], ["all", ["==", ["get", "kind"], "macroregion"], ["<", ["zoom"], 6]]];
const LINES: BaseLayer[] = [
  { id: "boundary_state", type: "line", "source-layer": "boundaries", minzoom: 4, filter: STATE_FILTER, paint: { "line-color": "#333", "line-width": 1 } },
  { id: "road_mot_case_noramp", type: "line", "source-layer": "roads", minzoom: 5, paint: { "line-color": { stops: [[5, "#1a1a1a"], [12, "#232323"]] } } },
  { id: "tunnel_mot_case", type: "line", "source-layer": "roads", minzoom: 5, paint: { "line-color": "#232323" } },
  { id: "road_mot_fill_noramp", type: "line", "source-layer": "roads", minzoom: 10, paint: { "line-color": "#494949" } },
  { id: "tunnel_mot_fill", type: "line", "source-layer": "roads", minzoom: 10, paint: { "line-color": "#414758" } },
  { id: "road_mot_case_ramp", type: "line", "source-layer": "roads", minzoom: 12, paint: { "line-color": "#1a1a1a" } },
  { id: "road_mot_fill_ramp", type: "line", "source-layer": "roads", minzoom: 12, paint: { "line-color": "#414758" } },
  { id: "boundary_country_outline", type: "line", "source-layer": "boundaries", minzoom: 6, filter: ["==", ["get", "kind_detail"], 2], paint: { "line-color": "#2C353C", "line-width": 8 } },
  { id: "boundary_country_inner", type: "line", "source-layer": "boundaries", filter: ["==", ["get", "kind_detail"], 2], paint: { "line-color": "#666", "line-width": 1.5 } },
  { id: "poi_park", type: "symbol", source: "protomaps", "source-layer": "pois", minzoom: 15, filter: ["==", ["get", "kind"], "park"] },
];
const CTX = { dark: true, satellite: false };

describe("what the settings reach at the radar's own zoom", () => {
  it("draws state lines below zoom 6 too", () => {
    const states = op(basemapOps(LINES, style(), CTX), "boundary_state")!;
    expect(states.filter).toEqual(["any", ["==", ["get", "kind_detail"], 4], ["all", ["==", ["get", "kind"], "macroregion"], ["<", ["zoom"], 6]]]);
    // Filters without that limit stay as they are, and nothing else gets one.
    expect(statesWhenZoomedOut(["==", ["get", "kind_detail"], 4])).toEqual(["==", ["get", "kind_detail"], 4]);
    expect(basemapOps(CARTO, style(), CTX).some((o) => "filter" in o)).toBe(false);
  });

  it("colors a road's outline while it's all there is of the road", () => {
    const ops = basemapOps(LINES, style({ roadColor: "#f97316" }), CTX);
    expect(op(ops, "road_mot_case_noramp")!.paint["line-color"]).toEqual({ stops: [[9.99, "#f97316"], [10, "#1a1a1a"], [12, "#232323"]] });
    expect(op(ops, "tunnel_mot_case")!.paint["line-color"]).toEqual({ stops: [[9.99, "#f97316"], [10, "#232323"]] });
    expect(op(ops, "road_mot_fill_noramp")!.paint["line-color"]).toBe("#f97316");
    // An outline that always has its fill stays an outline, and the map's own colour puts everything back.
    expect(op(ops, "road_mot_case_ramp")!.paint["line-color"]).toBe("#1a1a1a");
    const back = basemapOps(LINES, style(), CTX);
    expect(op(back, "road_mot_case_noramp")!.paint["line-color"]).toEqual({ stops: [[5, "#1a1a1a"], [12, "#232323"]] });
  });

  it("keeps a picked country color to the line itself", () => {
    const ops = basemapOps(LINES, style({ countries: { show: true, color: "#f472b6", width: 3 } }), CTX);
    expect(op(ops, "boundary_country_inner")!.paint).toEqual({ "line-color": "#f472b6", "line-width": 4.5 });
    expect(op(ops, "boundary_country_outline")!.paint).toEqual({});
    const off = basemapOps(LINES, style({ countries: { show: false, color: null, width: 1 } }), CTX);
    expect(op(off, "boundary_country_outline")!.layout.visibility).toBe("none");
  });

  it("names airports and peaks where the basemap doesn't", () => {
    const own = placeNamesOfOurOwn(LINES, style(), CTX, ["Font"])!;
    expect(own.before).toBe("poi_park");
    expect(own.layers.map((l) => [l.id, l.source, l.minzoom])).toEqual([["own-airports", "protomaps", 10], ["own-peaks", "protomaps", 11]]);
    expect(placeNamesOfOurOwn(LINES, style({ poiLabels: false }), CTX, ["Font"])).toBeNull();
    expect(placeNamesOfOurOwn(CARTO, style(), CTX, ["Font"])).toBeNull();
    const named: BaseLayer[] = [...LINES, { id: "poi_airport", type: "symbol", source: "protomaps", "source-layer": "pois", filter: ["==", ["get", "kind"], "aerodrome"] }];
    expect(placeNamesOfOurOwn(named, style(), CTX, ["Font"])).toBeNull();
  });

  it("shows county lines at every zoom when their look is changed from too far out to see them", () => {
    const near = DEFAULT_MAP_STYLE.counties;
    expect(changeCounties(near, { color: "#ffffff" }, 6)).toEqual({ show: "always", color: "#ffffff", width: 1 });
    expect(changeCounties(near, { color: "#ffffff" }, 10).show).toBe("near");
    expect(changeCounties(near, { width: 2 }, null).show).toBe("near");
    expect(changeCounties({ ...near, show: "always" }, { width: 2 }, 6)).toEqual({ show: "always", color: null, width: 2 });
  });
});

describe("the tilt a map in 3D starts with", () => {
  it("is the usual one when 3D and the basemap change together: the map before couldn't tilt", () => {
    expect(startPitch({ pitch: 0, tiltable: false }, true)).toBe(START_PITCH);
    expect(startPitch(null, true)).toBe(START_PITCH);
  });
  it("stays as it was for another basemap, also flat", () => {
    expect(startPitch({ pitch: 0, tiltable: true }, true)).toBe(0);
    expect(startPitch({ pitch: 35, tiltable: true }, false)).toBe(35);
  });
  it("is none where nothing stands on the map: buildings far out, or somebody laid it flat", () => {
    const buildings = { terrain3d: false, buildings3d: true };
    expect(startPitch(null, stands(buildings, 6))).toBe(0);
    expect(startPitch(null, stands(buildings, 15))).toBe(START_PITCH);
    expect(startPitch(null, stands({ ...buildings, terrain3d: true }, 6))).toBe(START_PITCH);
    expect(STANDS_FROM).toBe(BUILDINGS_FROM);
  });
});

describe("namesAboveGround", () => {
  /** What the map ends up as: the names moved up, then our layers under the first name. */
  const stacked = (layers: { id: string; type: string }[]) => {
    const { early, next } = namesAboveGround(layers);
    const ids = layers.map((l) => l.id).filter((id) => !early.includes(id));
    ids.splice(next ? ids.indexOf(next) : ids.length, 0, ...early);
    ids.splice(early[0] || next ? ids.indexOf((early[0] ?? next)!) : ids.length, 0, "radar", "warnings");
    return ids;
  };
  const land = { id: "land", type: "background" }, road = { id: "road", type: "line" }, houses = { id: "houses", type: "fill" };
  const river = { id: "river name", type: "symbol" }, town = { id: "town name", type: "symbol" };

  it("puts radar and warnings over every road and building, also where a river's name comes before them (CARTO's light styles)", () => {
    expect(stacked([land, river, road, houses, town])).toEqual(["land", "road", "houses", "radar", "warnings", "river name", "town name"]);
  });

  it("changes nothing where all names come last (CARTO's dark style)", () => {
    expect(namesAboveGround([land, road, houses, river, town])).toEqual({ early: [], next: "river name" });
    expect(stacked([land, road, houses, river, town])).toEqual(["land", "road", "houses", "radar", "warnings", "river name", "town name"]);
  });

  it("keeps the names on top when the last layer isn't one, and copes with a map without names", () => {
    expect(stacked([land, river, road, town, houses])).toEqual(["land", "road", "houses", "radar", "warnings", "river name", "town name"]);
    expect(stacked([land])).toEqual(["land", "radar", "warnings"]);
  });
});

/** Every layer of CARTO's three styles as served on December 23, 2026, in order (id, type, source, zooms; a filter only where a test asks it). */
describe.each(Object.entries(CARTO_STYLES) as [string, BaseLayer[]][])("what is over and under the radar on CARTO's %s", (name, layers) => {
  const slots = Object.values(SLOTS);
  const underNames = slots.slice(0, slots.indexOf(SLOTS.warnings) + 1);
  const { early, next } = namesAboveGround(layers);
  const streets = streetLines(layers, streetKinds({ on: true, onAir: false, saveData: false }), name === "dark-matter" ? "dark" : "light");
  // As components/map/map-view.tsx does it: the early names move up, our slots go under the first name, a layer goes under its slot.
  const stack = layers.map((l) => l.id).filter((id) => !early.includes(id));
  stack.splice(next ? stack.indexOf(next) : stack.length, 0, ...early);
  stack.splice(stack.indexOf(early[0] ?? next!), 0, ...underNames);
  stack.splice(stack.indexOf(SLOTS.radar), 0, "radar");
  stack.splice(stack.indexOf(SLOTS.streets), 0, ...streets.map((l) => l.id));
  const radar = stack.indexOf("radar");
  const at = (id: string) => stack.indexOf(id);

  it("keeps every layer of the basemap, one time", () => {
    expect(layers.length).toBeGreaterThan(80);
    expect(stack.filter((id) => layers.some((l) => l.id === id)).sort()).toEqual(layers.map((l) => l.id).sort());
  });

  it("has no road, building, water or other ground over the radar but our thin lines", () => {
    expect(layers.filter((l) => l.type !== "symbol" && at(l.id) > radar).map((l) => l.id)).toEqual([]);
    const over = stack.slice(radar + 1).filter((id) => !layers.some((l) => l.id === id) && !slots.includes(id as (typeof slots)[number]));
    expect(over).toEqual(streets.map((l) => l.id));
    expect(over).toHaveLength(name === "dark-matter" ? 13 : 12);
  });

  it("has no name under the radar, our lines or the warnings", () => {
    const names = layers.filter((l) => l.type === "symbol");
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((l) => at(l.id) < at(SLOTS.warnings)).map((l) => l.id)).toEqual([]);
  });

  it("names a river over the radar: North Fork Kentucky River at Hazard, KY", () => {
    const river = { type: 2, properties: { kind: "river", name: "North Fork Kentucky River" } };
    const drawnBy = layers.filter((l) => l.type === "symbol" && l["source-layer"] === "water" && featureFilter(l.filter as never, "filter").filter({ zoom: 13 } as never, river as never));
    expect(drawnBy.map((l) => l.id)).toEqual(["waterway_label"]);
    expect(at("waterway_label")).toBeGreaterThan(at(SLOTS.warnings));
    // The light styles have it under their roads, which is why it's moved.
    expect(early).toEqual(name === "dark-matter" ? [] : ["waterway_label"]);
  });

  it("draws our lines from the source and layers the basemap has its streets and houses in", () => {
    expect(new Set(streets.map((l) => l.source))).toEqual(new Set(["protomaps"]));
    for (const l of streets) expect(layers.some((b) => b.source === l.source && b["source-layer"] === l["source-layer"])).toBe(true);
  });
});
