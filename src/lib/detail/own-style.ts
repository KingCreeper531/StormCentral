/**
 * Our own base map for weather (trial): OpenStreetMap in the Protomaps schema plus Overture's buildings and house
 * numbers. Quiet grays with no color of their own, so radar has all of it; more to see the closer in.
 */
import type { StyleSpecification } from "maplibre-gl";

const LOOK = {
  dark: {
    land: "#030406", green: "#070a09", town: "#07090d", water: "#0a121e", stream: "#13233a", building: "#141920", buildingEdge: "#333c4a", runway: "#1a1f27",
    road: { mot: "#59657a", trunk: "#4a5568", sec: "#394252", minor: "#2b323e", service: "#20262f" }, edge: "#030406", rail: "#2a313d",
    country: "#7c8798", state: "#566173", county: "#333c4a", text: "#e4e9f1", soft: "#c3ccd9", faint: "#c9d1dd", waterText: "#8fb0de", halo: "#030406",
  },
  light: {
    land: "#f5f6f8", green: "#eaf0ec", town: "#eff0f3", water: "#d3dce7", stream: "#b9c8da", building: "#e3e6eb", buildingEdge: "#b9c0ca", runway: "#dfe3e8",
    road: { mot: "#ffffff", trunk: "#ffffff", sec: "#ffffff", minor: "#ffffff", service: "#ffffff" }, edge: "#aab3bf", rail: "#c3c9d1",
    country: "#6f7885", state: "#8d96a3", county: "#b7bec8", text: "#1d2530", soft: "#3b4553", faint: "#475262", waterText: "#335c8c", halo: "#ffffff",
  },
} as const;

const z = (...stops: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
const kind = (...k: string[]) => ["in", ["get", "kind"], ["literal", k]];
const detail = (...k: string[]) => ["in", ["get", "kind_detail"], ["literal", k]];
const NAME = ["coalesce", ["get", "name:en"], ["get", "name"]];
const MED = ["Montserrat Medium"], SEMI = ["Montserrat SemiBold"];

const ROADS: [id: string, filter: unknown, from: number, width: unknown, edge: number][] = [
  ["service", ["all", kind("minor_road"), detail("service")], 14.5, z(14.5, 0.4, 16, 2.4, 18, 8), 0.8],
  ["minor", ["all", kind("minor_road"), ["!", detail("service")]], 12.4, z(12.4, 0.35, 14, 1.4, 16, 6, 18, 17), 1],
  ["sec", ["all", kind("major_road"), detail("secondary", "tertiary", "secondary_link", "tertiary_link")], 9.5, z(9.5, 0.4, 12, 1.3, 14, 3.6, 16, 9, 18, 23), 1.2],
  ["trunk", ["all", kind("major_road"), detail("trunk", "primary", "trunk_link", "primary_link")], 6.5, z(6.5, 0.4, 10, 1.3, 12, 2.3, 14, 5, 16, 11, 18, 27), 1.4],
  ["mot", kind("highway"), 4.5, z(4.5, 0.5, 8, 1.2, 10, 1.9, 12, 3, 14, 6, 16, 14, 18, 30), 1.6],
];

export function ownStyle(dark: boolean, origin: string): StyleSpecification {
  const c = LOOK[dark ? "dark" : "light"];
  const face = (w: number) => [
    { url: `${origin}/detail/fonts/montserrat-latin-${w}-normal.woff2`, "unicode-range": ["U+0000-00FF", "U+2000-206F"] },
    { url: `${origin}/detail/fonts/montserrat-latin-ext-${w}-normal.woff2`, "unicode-range": ["U+0100-02BA"] },
  ];
  const label = (color: string, halo = 1.3) => ({ "text-color": color, "text-halo-color": c.halo, "text-halo-width": halo });
  const layers: Record<string, unknown>[] = [
    { id: "background", type: "background", paint: { "background-color": c.land } },
    { id: "town", type: "fill", source: "own", "source-layer": "landuse", minzoom: 9, maxzoom: 13, filter: kind("residential"), paint: { "fill-color": c.town } },
    { id: "green", type: "fill", source: "own", "source-layer": "landuse", minzoom: 11, filter: ["!", kind("residential", "aerodrome", "runway", "airfield", "military")], paint: { "fill-color": c.green } },
    { id: "water", type: "fill", source: "own", "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.water } },
    { id: "waterway", type: "line", source: "own", "source-layer": "water", minzoom: 8, filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": c.stream, "line-width": z(8, 0.4, 13, 1, 17, 3) } },
    { id: "runway", type: "line", source: "own", "source-layer": "roads", minzoom: 10.5, filter: ["all", kind("aeroway")], paint: { "line-color": c.runway, "line-width": ["interpolate", ["exponential", 1.8], ["zoom"], 10.5, ["match", ["get", "kind_detail"], "runway", 1, 0.3], 16, ["match", ["get", "kind_detail"], "runway", 26, 9]] } },
    { id: "building", type: "fill", source: "own-detail", "source-layer": "buildings", minzoom: 13.6, paint: { "fill-color": c.building, "fill-outline-color": c.buildingEdge, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13.6, 0.2, 15, 1] } },
    { id: "boundary_county", type: "line", source: "own", "source-layer": "boundaries", minzoom: 9, filter: ["==", ["get", "kind"], "county"], paint: { "line-color": c.county, "line-width": z(9, 0.8, 14, 1.6) } },
    ...ROADS.filter(([, , , , e]) => e && !dark).map(([id, filter, from, width]) => ({ id: `road_${id}_case`, type: "line", source: "own", "source-layer": "roads", minzoom: from, filter, layout: { "line-join": "round", "line-cap": "butt" }, paint: { "line-color": c.edge, "line-width": plus(width as unknown[], 1.6), "line-opacity": ["interpolate", ["linear"], ["zoom"], from, 0.55, from + 2, 1] } })),
    ...ROADS.map(([id, filter, from, width]) => ({ id: `road_${id}_fill`, type: "line", source: "own", "source-layer": "roads", minzoom: from, filter, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": c.road[id as "mot"], "line-width": width } })),
    { id: "rail", type: "line", source: "own", "source-layer": "roads", minzoom: 12, filter: kind("rail"), paint: { "line-color": c.rail, "line-width": z(12, 0.5, 16, 1.6), "line-dasharray": [4, 2] } },
    { id: "boundary_state", type: "line", source: "own", "source-layer": "boundaries", minzoom: 3, filter: ["==", ["get", "kind"], "region"], paint: { "line-color": c.state, "line-width": z(3, 0.6, 8, 1.4, 14, 2.4) } },
    { id: "boundary_country", type: "line", source: "own", "source-layer": "boundaries", filter: ["==", ["get", "kind"], "country"], paint: { "line-color": c.country, "line-width": z(1, 0.6, 6, 1.4, 14, 3) } },
    // Names. The first of them is where radar goes under.
    { id: "waterway_label", type: "symbol", source: "own", "source-layer": "water", minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], ["has", "name"]], layout: { "symbol-placement": "line", "text-field": NAME, "text-font": MED, "text-size": 11, "text-letter-spacing": 0.06, "symbol-spacing": 400 }, paint: label(c.waterText) },
    { id: "housenumber", type: "symbol", source: "own-detail", "source-layer": "addr", minzoom: 16.3, layout: { "text-field": ["get", "n"], "text-font": MED, "text-size": ["interpolate", ["linear"], ["zoom"], 16, 9, 19, 13], "text-padding": 3 }, paint: label(c.faint, 1.2) },
    { id: "roadname_minor", type: "symbol", source: "own", "source-layer": "roads", minzoom: 14.8, filter: ["all", kind("minor_road"), ["has", "name"]], layout: { "symbol-placement": "line", "text-field": NAME, "text-font": MED, "text-size": ["interpolate", ["linear"], ["zoom"], 15, 10, 18, 13], "symbol-spacing": 320 }, paint: label(c.soft) },
    { id: "roadname_major", type: "symbol", source: "own", "source-layer": "roads", minzoom: 12.6, filter: ["all", kind("major_road", "highway"), ["has", "name"]], layout: { "symbol-placement": "line", "text-field": NAME, "text-font": MED, "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10.5, 18, 14], "symbol-spacing": 420 }, paint: label(c.soft) },
    { id: "roadref", type: "symbol", source: "own", "source-layer": "roads", minzoom: 7.5, filter: ["all", kind("highway", "major_road"), ["has", "shield_text"], ["any", ["==", ["get", "network"], "US:I"], ["all", [">=", ["zoom"], 9.5], ["==", ["get", "network"], "US:US"]]]], layout: { "symbol-placement": "line", "symbol-spacing": 460, "text-field": ["concat", ["match", ["get", "network"], "US:I", "I-", "US "], ["get", "shield_text"]], "text-font": SEMI, "text-size": 10, "text-rotation-alignment": "viewport", "text-pitch-alignment": "viewport", "icon-image": dark ? "own-shield-dark" : "own-shield-light", "icon-text-fit": "both", "icon-text-fit-padding": [2, 4, 2, 4], "icon-rotation-alignment": "viewport" }, paint: { "text-color": dark ? "#dbe2ec" : "#28303b" } },
    { id: "watername_lake", type: "symbol", source: "own", "source-layer": "pois", minzoom: 9, filter: ["all", kind("water"), ["has", "name"], [">=", ["zoom"], ["coalesce", ["get", "min_zoom"], 12]]], layout: { "text-field": NAME, "text-font": MED, "text-size": 11, "text-max-width": 7 }, paint: label(c.waterText) },
    { id: "place_suburb", type: "symbol", source: "own", "source-layer": "places", minzoom: 12, filter: kind("neighbourhood", "macrohood"), layout: { "text-field": NAME, "text-font": MED, "text-size": 11.5, "text-max-width": 8, "text-padding": 8 }, paint: label(c.faint) },
    { id: "place_village", type: "symbol", source: "own", "source-layer": "places", minzoom: 10, filter: ["all", kind("locality"), ["!", detail("city", "town")]], layout: { "text-field": NAME, "text-font": MED, "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 15, 14.5], "text-max-width": 8 }, paint: label(c.soft, 1.5) },
    { id: "place_town", type: "symbol", source: "own", "source-layer": "places", minzoom: 7.5, filter: ["all", kind("locality"), detail("town")], layout: { "text-field": NAME, "text-font": MED, "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11.5, 12, 14.5, 15, 17], "text-max-width": 8, "symbol-sort-key": ["-", 0, ["coalesce", ["get", "population"], 0]] }, paint: label(c.text, 1.6) },
    { id: "place_state", type: "symbol", source: "own", "source-layer": "places", minzoom: 4, maxzoom: 7, filter: kind("region"), layout: { "text-field": NAME, "text-font": MED, "text-size": 12, "text-letter-spacing": 0.08, "text-max-width": 8 }, paint: label(c.faint) },
    { id: "place_city", type: "symbol", source: "own", "source-layer": "places", minzoom: 4, maxzoom: 15, filter: ["all", kind("locality"), detail("city")], layout: { "text-field": NAME, "text-font": SEMI, "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 8, 14, 12, 19], "text-max-width": 8, "symbol-sort-key": ["-", 0, ["coalesce", ["get", "population"], 0]] }, paint: label(c.text, 1.7) },
    { id: "place_country", type: "symbol", source: "own", "source-layer": "places", maxzoom: 5, filter: kind("country"), layout: { "text-field": NAME, "text-font": SEMI, "text-size": 13, "text-max-width": 7 }, paint: label(c.soft, 1.6) },
  ];
  return {
    version: 8,
    name: "Storm Central",
    "font-faces": { "Montserrat Medium": face(500), "Montserrat SemiBold": face(600) },
    sources: {
      own: { type: "vector", tiles: ["own://base/{z}/{x}/{y}"], minzoom: 0, maxzoom: 15, attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' },
      "own-detail": { type: "vector", tiles: ["own://detail/{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" },
    },
    layers,
  } as unknown as StyleSpecification;
}

/** A width curve, `n` px wider at every zoom. */
const plus = (w: unknown[], n: number) => w.map((v, i) => (i >= 4 && i % 2 === 0 ? (v as number) + n : v));

/**
 * Close in, thin lines above the radar: streets, then the outlines of houses. A soft dark edge and a light middle show on
 * every radar color and cover next to none of it. Works on any base map in the Protomaps schema.
 */
export function linesOver(source: string, houses: string): Record<string, unknown>[] {
  const lines: [id: string, source: string, layer: string, filter: unknown, from: number, width: [number, number][], strength: unknown][] = [
    ["house", houses, "buildings", ["==", ["geometry-type"], "Polygon"], 14.6, [[14.6, 0.4], [17, 1]], ["interpolate", ["linear"], ["zoom"], 14.6, 0.3, 16, 0.85]],
    ["minor", source, "roads", kind("minor_road"), 12.6, [[12.6, 0.4], [15, 1], [17, 2]], ["interpolate", ["linear"], ["zoom"], 12.6, 0.3, 15, 1]],
    ["major", source, "roads", kind("major_road"), 10.5, [[10.5, 0.5], [14, 1.4], [17, 3]], ["interpolate", ["linear"], ["zoom"], 10.5, 0.4, 13, 1]],
    ["highway", source, "roads", kind("highway"), 9, [[9, 0.7], [14, 2], [17, 4]], ["interpolate", ["linear"], ["zoom"], 9, 0.5, 12, 1]],
  ];
  const by = (e: unknown, k: number) => (e as unknown[]).map((v, i) => (i >= 4 && i % 2 === 0 ? Math.round((v as number) * k * 1000) / 1000 : v));
  return [["edge", "#000000", 0.22, 1.4], ["line", "#ffffff", 0.42, 0]].flatMap(([part, color, opacity, extra]) =>
    lines.map(([id, src, layer, filter, from, width, strength]) => ({
      id: `over_${id}_${part}`, type: "line", source: src, "source-layer": layer, minzoom: from, filter,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": color, "line-opacity": by(strength, opacity as number), "line-width": ["interpolate", ["linear"], ["zoom"], ...width.flatMap(([z, w]) => [z, w + (extra as number)])] },
    })),
  );
}
