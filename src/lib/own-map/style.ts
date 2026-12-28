/**
 * The look of our own background map: ground, water, roads, borders, houses and names in a dark, a light and a
 * colored ("streets") version. Quiet on purpose, because radar and warnings have to be what one sees first.
 *
 * It draws the tiles scripts/own-map builds, and just as well CARTO's, which stand in where one of ours doesn't come:
 * both are in Protomaps' schema (layers places, roads, water…). What a layer is, lib/map/style reads from its source
 * layer, its filter and its id (road_mot_case, boundary_state…), so the person's map settings work on it like on any
 * other basemap. Names are last, so our own layers go between all ground and all names.
 *
 * Whatever a layer here asks a tile for has to survive ./trim (trim.test.ts compares them).
 */
import type { StyleSpecification } from "maplibre-gl";

export type OwnLook = "dark" | "light" | "streets";
export const OWN_LOOKS: readonly OwnLook[] = ["dark", "light", "streets"];

/** The houses and house numbers have a source of their own: they come after the map and never hold it up. */
export const MAP_SOURCE = "protomaps";
export const HOUSES_SOURCE = "houses";
/** Their numbers are a third of what the houses weigh and only drawn close in: nobody loads them before. */
export const NUMBERS_SOURCE = "housenumbers";
/** The big cities the world's tiles bring too late: without them the whole country's view has no name between Chicago and the West Coast. */
export const CITIES_SOURCE = "cities";
/**
 * Where each is, the zoom from which the tiles have it (it goes on from there without a gap), and how many thousand
 * people live in and around it: where two are too close, the bigger one stays. Those the tiles do have in time are here for that alone, or
 * Austin would keep Houston off the map and Boston's place would go to a smaller neighbor. By the name the tiles know it by.
 */
const FAR_CITIES: Record<string, [lon: number, lat: number, until: number, people: number, but?: { /** In English. */ en?: string; /** Not from 3 on. */ from?: number; /** Before bigger ones, whose names have room on their other side. */ first?: true }]> = {
  Denver: [-104.99, 39.74, 4, 2960], Minneapolis: [-93.27, 44.98, 4, 3690], Detroit: [-83.05, 42.33, 4, 4340, { first: true }], "Saint Louis": [-90.2, 38.63, 4, 2800], Dallas: [-96.8, 32.78, 5, 7640], "Kansas City": [-94.58, 39.1, 4, 2190],
  "Salt Lake City": [-111.89, 40.76, 5, 1260], Boston: [-71.06, 42.36, 5, 4940], Nashville: [-86.78, 36.16, 5, 2010], Anchorage: [-149.9, 61.22, 5, 400], Honolulu: [-157.86, 21.31, 5, 1010],
  "San Diego": [-117.16, 32.72, 5, 3270], Austin: [-97.74, 30.27, 5, 2280], Charlotte: [-80.84, 35.23, 5, 2660], Indianapolis: [-86.16, 39.77, 5, 2110], "Oklahoma City": [-97.52, 35.47, 5, 1430],
  Billings: [-108.5, 45.78, 6, 185], "San Juan": [-66.11, 18.47, 7, 2080], Ponce: [-66.61, 18.01, 7, 280], "Mayagüez": [-67.14, 18.2, 7, 220],
  "New York": [-74.006, 40.713, 5, 19570], "Los Angeles": [-118.24, 34.05, 5, 13200], Chicago: [-87.624, 41.876, 5, 9440], Houston: [-95.37, 29.76, 5, 7120], "San Francisco": [-122.42, 37.77, 5, 4570],
  "Montréal": [-73.57, 45.5, 5, 4290, { en: "Montreal" }], Halifax: [-63.59, 44.65, 5, 470],
  // A stone's throw from El Paso, which it would keep off the map farther out.
  "Ciudad Juárez": [-106.48, 31.74, 11, 1510, { from: 10 }],
  // Kauaʻi's only name from afar, the biggest town around Anchorage, and two on the way from there to Fairbanks.
  "Līhuʻe": [-159.37, 21.98, 7, 8, { en: "Lihue", from: 5 }], Wasilla: [-149.44, 61.58, 7, 9, { from: 6 }], Healy: [-149.02, 63.87, 8, 1, { from: 5 }], Talkeetna: [-150.11, 62.32, 8, 1, { from: 6 }],
};
/** The tiles have the states' names, but not this one. It stands in the sea south of the island: on it, it would cover the towns. */
/** New York's five, which the tiles bring with zoom 12: without them its map names a corner of Jersey City and not Manhattan. */
/** Those of them with another name in Spanish, as the tiles write it. */
const FAR_IN_SPANISH: Record<string, string> = { "New York": "Nueva York", "Saint Louis": "San Luis", "Los Angeles": "Los Ángeles", "Oklahoma City": "Ciudad de Oklahoma", Indianapolis: "Indianápolis", "Montréal": "Montreal" };
const BOROUGHS: Record<string, [lon: number, lat: number]> = { Manhattan: [-73.98, 40.765], Brooklyn: [-73.945, 40.672], Queens: [-73.85, 40.73], "The Bronx": [-73.885, 40.84], "Staten Island": [-74.13, 40.605] };
/** Big open country people are warned in that the tiles name only from zoom 12, at the same place. */
const FAR_PARKS: Record<string, [lon: number, lat: number]> = { "Land Between the Lakes National Recreation Area": [-88.04, 36.746] };
const PARK_ZOOM = { from: 9, tiles: 12 } as const;
const BOROUGH_ZOOM = { from: 10, tiles: 13, until: 16 } as const;
/**
 * Up to here a town is a dot with its name beside it, and from here on the name alone, in its middle: the dot has faded by
 * then. The two layers part by the zoom of the tile and not by the map's: a tilted map has finer tiles near by and coarser
 * ones far off than its zoom says, and with a limit of the layer the towns on those would have no name at all.
 */
const DOTS_UNTIL = 11;
/** The finest tiles of a tilted map are two zooms finer than it. */
const NAMES_ALONE = DOTS_UNTIL - 2;
/** Neighborhoods of a few blocks that are entered as villages: named with the other neighborhoods. */
const BLOCKS = ["Communipaw", "Central Stickney", "Firestone Park"];
/**
 * Islands by the names people there give them, which the tiles don't have: the weather service warns by island. Until a
 * town of the same name takes over (Culebra), or one is close enough to see nothing else.
 */
const ISLANDS: Record<string, [lon: number, lat: number, from: number, until: number]> = {
  "Kauaʻi": [-159.53, 22.07, 6, 10], "Niʻihau": [-160.15, 21.9, 7, 10], "Oʻahu": [-157.97, 21.47, 6, 10], "Molokaʻi": [-157.0, 21.13, 6, 10], "Lānaʻi": [-156.93, 20.83, 7, 10], /* Then its county has the name. */ Maui: [-156.33, 20.8, 6, 9],
  // Hawaiʻi is the state's name too, which stands beside it.
  "Big Island": [-155.5, 19.6, 6, 10],
  Vieques: [-65.43, 18.12, 7, 11], Culebra: [-65.28, 18.32, 6, 7], "St. Thomas": [-64.93, 18.35, 7, 11], "St. John": [-64.74, 18.34, 8, 11], "St. Croix": [-64.77, 17.73, 6, 11],
  Guam: [144.78, 13.45, 5, 10], /* In the sea beside it: below it, it would stand on Tinian. */ Saipan: [145.56, 15.22, 6, 9], Tinian: [145.63, 15.0, 7, 11], Rota: [145.21, 14.15, 6, 11], Tutuila: [-170.72, -14.31, 6, 11],
};
const PUERTO_RICO = { name: "Puerto Rico", at: [-66.4, 17.6], from: 5, until: 8 } as const;
export const MAP_MAX_ZOOM = 15;
export const HOUSES_ZOOM = 14;

export const OSM_CREDIT = '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>';
export const OVERTURE_CREDIT = '<a href="https://docs.overturemaps.org/attribution/" target="_blank">© Overture Maps Foundation</a>';

const MEDIUM = ["Montserrat Medium"];
const BOLD = ["Montserrat SemiBold"];
const ITALIC = ["Montserrat Medium Italic"];
const FONT_FILES: Record<string, string> = { "Montserrat Medium": "500-normal", "Montserrat SemiBold": "600-normal", "Montserrat Medium Italic": "500-italic" };
/** The letters of English and Spanish, and those of the rest of Europe's names, which are only loaded when one comes up. Anything else is drawn in the device's own font. */
const LETTERS = {
  latin: ["U+0000-00FF", "U+0131", "U+0152-0153", "U+02BB-02BC", "U+02C6", "U+02DA", "U+02DC", "U+2000-206F", "U+20AC", "U+2122", "U+2191", "U+2193", "U+2212", "U+2215", "U+FEFF", "U+FFFD"],
  "latin-ext": ["U+0100-0130", "U+0132-0151", "U+0154-02BA", "U+02BD-02C5", "U+02C7-02CC", "U+1E00-1E9F", "U+1EF2-1EFF"],
};
export const FONT_FOLDER = "/fonts/map";

interface Colors {
  land: string;
  green: string;
  town: string;
  water: string;
  river: string;
  runway: string;
  house: string;
  houseEdge: string;
  path: string;
  rail: string;
  /** Each kind of road: its edge, and what fills it. */
  service: [string, string];
  minor: [string, string];
  main: [string, string];
  primary: [string, string];
  highway: [string, string];
  /** The two widest where they are a hair's breadth and the edge is all there is of them. */
  roadAfar: string;
  /** Rivers from afar, where there are many of them. */
  riverAfar: string;
  county: string;
  state: string;
  country: string;
  countryGlow: string;
  halo: string;
  /** Names, from a country's to a house's. */
  countryName: string;
  stateName: string;
  city: string;
  town_: string;
  village: string;
  suburb: string;
  dot: string;
  roadName: string;
  plate: string;
  plateName: string;
  waterName: string;
  /** A sea's or a lake's before zoom 11, where nobody looks for it under the rain. */
  waterAfar: string;
  waterHalo: string;
  place: string;
  number: string;
}

const COLORS: Record<OwnLook, Colors> = {
  dark: {
    land: "#030406", green: "#0b110e", town: "#17181c", water: "#0d1e30", river: "#3f5a6d", runway: "#14171d",
    house: "#14171d", houseEdge: "#262b35", path: "#20242c", rail: "#1d2027",
    service: ["#15181e", "#1c2028"], minor: ["#2b303b", "#2f3541"], main: ["#363c4a", "#3c4352"], primary: ["#232830", "#4a5061"], highway: ["#262a33", "#555b69"], roadAfar: "#4a505e", riverAfar: "#293d4c",
    county: "#262c36", state: "#565861", country: "#6a6c6f", countryGlow: "#1b2128",
    halo: "#05070b", countryName: "#8b9aa4", stateName: "#8fa0ab", city: "#dbe5ed", town_: "#cbd2e0", village: "#b9bec9", suburb: "#c4cad5", dot: "#8b98a6",
    roadName: "#a4a8b0", plate: "#1a1e26", plateName: "#9aa2b1", waterName: "#a9c9df", waterAfar: "#6f8798", waterHalo: "#05070b", place: "#c3d6c6", number: "#6d7684",
  },
  light: {
    land: "#fafaf8", green: "#eaf2e9", town: "#f4f4f2", water: "#d4dadc", river: "#cbd6da", runway: "#e6e7e8",
    house: "#ebebea", houseEdge: "#d9d9d8", path: "#dcdcdc", rail: "#dadada",
    service: ["#e4e4e4", "#ffffff"], minor: ["#e0e0e0", "#ffffff"], main: ["#dadada", "#ffffff"], primary: ["#d6d6d6", "#ffffff"], highway: ["#cdcfd1", "#ffffff"], roadAfar: "#cdcfd1", riverAfar: "#cbd6da",
    county: "#e3cfd1", state: "#dcc2c5", country: "#cfa9ad", countryGlow: "#f1e9e7",
    halo: "#fafaf8", countryName: "#8a99a4", stateName: "#7c8a96", city: "#3f5162", town_: "#46586a", village: "#506273", suburb: "#3d4955", dot: "#566878",
    roadName: "#737a82", plate: "#eef0f1", plateName: "#6c7680", waterName: "#2b566a", waterAfar: "#6c8792", waterHalo: "#eef1f1", place: "#36533f", number: "#95999e",
  },
  streets: {
    land: "#fbf8f3", green: "#e3edd9", town: "#f6f0e5", water: "#cbe1e4", river: "#bfdce0", runway: "#e6e5e2",
    house: "#f1e8d9", houseEdge: "#e2d3b9", path: "#ddd9d0", rail: "#d9d7d2",
    service: ["#efe3cd", "#ffffff"], minor: ["#eee2cc", "#ffffff"], main: ["#f1deae", "#fffdf0"], primary: ["#f3d795", "#fdf6cf"], highway: ["#edc876", "#ffe7a0"], roadAfar: "#edc876", riverAfar: "#bfdce0",
    county: "#d9c9cb", state: "#c9a9ad", country: "#c49ba0", countryGlow: "#f3ebe6",
    halo: "#fbf8f3", countryName: "#6b7d91", stateName: "#8290a0", city: "#2b4660", town_: "#38526b", village: "#46607a", suburb: "#374a5e", dot: "#34506c",
    roadName: "#6f7d8c", plate: "#fffaf0", plateName: "#6b6a60", waterName: "#1d5a69", waterAfar: "#41808d", waterHalo: "#e2eef0", place: "#33553a", number: "#a08a66",
  },
};

/** What the map paints under everything else. */
export const ownLand = (look: OwnLook) => COLORS[look].land;

type Json = unknown;
const get = (k: string): Json => ["get", k];
const is = (k: string, ...values: string[]): Json => (values.length === 1 ? ["==", get(k), values[0]] : ["in", get(k), ["literal", values]]);
const not = (f: Json): Json => ["!", f];
const all = (...f: Json[]): Json => ["all", ...f];
const num = (k: string, otherwise: number): Json => ["coalesce", get(k), otherwise];
/** From zoom to zoom: 6, 0.5, 11, 3 … */
const zoom = (...stops: Json[]): Json => ["interpolate", ["linear"], ["zoom"], ...stops];
const isLine: Json = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const isPoint: Json = ["in", ["geometry-type"], ["literal", ["Point", "MultiPoint"]]];

/**
 * A name in the app's language. English falls back on the name as people there write it, and Spanish does too: only a
 * name in other letters (Greek, Japanese) is better in English than not readable at all.
 */
export const nameIn = (lang: "en" | "es"): Json => (lang === "es" ? ["coalesce", get("name:es"), ["case", ["has", "script"], ["coalesce", get("name:en"), get("name")], get("name")]] : ["coalesce", get("name:en"), get("name")]);

export const GREENS = ["park", "national_park", "nature_reserve", "forest", "wood", "golf_course", "cemetery", "grass", "grassland", "meadow", "scrub", "garden", "recreation_ground", "village_green"];
/** Those big enough to be on the map of a whole region. */
export const BIG_GREENS = ["park", "national_park", "nature_reserve", "forest"];
export const TOWNS = ["residential"];
/** Open country people are out in, named farther out the bigger it is (min_zoom). */
export const OPEN = ["park", "national_park", "nature_reserve", "protected_area", "forest", "recreation_ground", "military", "camp_site", "caravan_site"];
/** The layer of points for US highways' plates in the tiles of zoom 8 and 9, whose primary roads have no numbers (scripts/own-map/plates.ts). */
export const PLATES = "plates";
/** What else is named close in. */
export const SIGHTS = ["stadium", "cemetery", "hospital", "university", "college", "attraction", "golf_course", "zoo"];

/** Roads from the smallest to the widest: id, what it is, from which zoom its edge and its fill are drawn, and how wide the edge is. The fill is narrower by `inset`. */
interface Road {
  id: string;
  what: Json;
  color: "service" | "minor" | "main" | "primary" | "highway";
  from: [edge: number, fill: number];
  width: number[];
  inset: number;
}
/**
 * The three widest get their fill little by little, over so many zooms: all at once, the whole country's roads jumped.
 * Farther out it can't be seen in a line this thin, and three more layers make the map slower to move.
 */
const FILL_FROM = 9;
const FILL_FULL = 10;
const link: Json = ["==", get("is_link"), true];
const ROADS: Road[] = [
  { id: "service", what: is("kind_detail", "service"), color: "service", from: [15, 15.5], width: [15, 1, 16, 3, 17, 6, 18, 8], inset: 1.5 },
  { id: "minor", what: all(is("kind", "minor_road"), not(is("kind_detail", "service"))), color: "minor", from: [12.5, 14.5], width: [12.5, 0.5, 14, 1.8, 15, 3, 16, 5, 17, 10, 18, 14], inset: 1.6 },
  { id: "ramp", what: all(is("kind", "highway", "major_road"), link), color: "main", from: [11.5, 13], width: [11.5, 0.8, 13, 2.4, 14, 3.5, 15, 5, 16, 8, 17, 10], inset: 1.4 },
  { id: "sec", what: all(is("kind_detail", "secondary", "tertiary"), not(link)), color: "main", from: [11, 12.5], width: [11, 0.9, 12, 1.5, 13, 2.8, 14, 4.5, 15, 6, 16, 8, 17, 12, 18, 16], inset: 1.6 },
  { id: "pri", what: all(is("kind_detail", "primary"), not(link)), color: "primary", from: [7, FILL_FROM], width: [7, 1, 8, 1.1, 11, 2.6, 13, 4, 14, 6, 15, 8, 16, 10, 17, 14, 18, 18], inset: 1.8 },
  { id: "trunk", what: all(is("kind_detail", "trunk"), not(link)), color: "primary", from: [5, FILL_FROM], width: [5, 0.6, 6, 1, 8, 1.3, 11, 2.8, 13, 4.2, 14, 6, 15, 8, 16, 10, 17, 14, 18, 18], inset: 1.8 },
  { id: "mot", what: all(is("kind", "highway"), not(link)), color: "highway", from: [5, FILL_FROM], width: [5, 0.5, 6, 0.8, 8, 1.2, 9, 1.8, 11, 3, 13, 5, 14, 7, 15, 9, 16, 11, 17, 14, 18, 22], inset: 1.8 },
];
const narrower = (width: number[], by: number, from: number) => width.flatMap((n, i) => (i % 2 ? [] : [[n, Math.max(width[i + 1]! - by, width[i + 1]! * 0.45)]])).filter(([z], i, a) => z! >= from || (a[i + 1]?.[0] ?? Infinity) > from).flat() as number[];

type Layer = Record<string, unknown> & { id: string };

function ground(c: Colors): Layer[] {
  const map = (id: string, type: string, from: string, more: Record<string, unknown>): Layer => ({ id, type, source: MAP_SOURCE, "source-layer": from, ...more });
  const round = { "line-join": "round", "line-cap": "round" };
  // A tunnel shows that it isn't on the ground.
  const seen: Json = ["case", ["==", get("is_tunnel"), true], 0.45, 1];
  // As stops: that is how a road color somebody picked gets onto the edges (../map/style: outlineColor).
  const edge = (r: Road) => (r.from[1] === FILL_FROM ? { stops: [[FILL_FROM, c.roadAfar], [10.5, c[r.color][0]]] } : c[r.color][0]);
  // Nothing on the ground comes in one step: the tiles bring the small woods and parks with zoom 10.
  const bigOnly: Json = ["case", is("kind", ...BIG_GREENS), 1, 0];
  return [
    { id: "background", type: "background", paint: { "background-color": c.land } },
    map("landuse_town", "fill", "landuse", { minzoom: 9, maxzoom: 13, filter: is("kind", ...TOWNS), paint: { "fill-color": c.town, "fill-opacity": zoom(9, 0, 10.5, 1, 12, 1, 13, 0) } }),
    map("landcover", "fill", "landuse", { minzoom: 7, filter: ["any", is("kind", ...BIG_GREENS), all([">=", ["zoom"], 10], is("kind", ...GREENS))], paint: { "fill-color": c.green, "fill-opacity": zoom(7, 0, 8.5, bigOnly, 10, bigOnly, 11.5, 1) } }),
    // Under the water: a river shows its own line only where it has no banks, and states don't meet in the middle of a lake.
    map("waterway", "line", "water", { minzoom: 8, filter: all(isLine, is("kind", "river", "canal", "stream")), layout: round, paint: { "line-color": { stops: [[9.5, c.riverAfar], [11, c.river]] }, "line-width": zoom(8, 0.5, 9, 1, 15, 2, 16, 3, 18, 5) } }),
    map("waterway_small", "line", "water", { minzoom: 13, filter: all(isLine, is("kind", "drain", "ditch")), layout: round, paint: { "line-color": c.river, "line-width": zoom(8, 0.5, 9, 1, 15, 2, 16, 3, 18, 5) } }),
    map("boundary_county", "line", "boundaries", { minzoom: 9, filter: ["==", get("kind_detail"), 6], paint: { "line-color": c.county, "line-width": zoom(9, 0.8, 12, 1.2) } }),
    map("boundary_state", "line", "boundaries", { minzoom: 3, filter: ["==", get("kind_detail"), 4], paint: { "line-color": c.state, "line-width": zoom(3, 0.4, 5, 0.7, 7, 1, 10, 1.4) } }),
    map("water", "fill", "water", { filter: ["!", ["any", isPoint, isLine]], paint: { "fill-color": c.water } }),
    map("runway", "line", "roads", { minzoom: 11, filter: is("kind_detail", "runway"), paint: { "line-color": c.runway, "line-width": zoom(11, 1, 13, 4, 15, 10, 17, 40) } }),
    map("taxiway", "line", "roads", { minzoom: 13, filter: is("kind_detail", "taxiway"), paint: { "line-color": c.runway, "line-width": zoom(13, 0.5, 15, 2.5, 17, 10) } }),
    map("road_path", "line", "roads", { minzoom: 15, filter: all(is("kind", "path"), not(is("kind_detail", "sidewalk", "crossing", "corridor"))), paint: { "line-color": c.path, "line-width": zoom(15, 0.5, 16, 1, 18, 2.5) } }),
    map("rail", "line", "roads", { minzoom: 11, filter: all(is("kind", "rail"), ["any", not(["has", "service"]), [">=", ["zoom"], 14]]), paint: { "line-color": c.rail, "line-width": zoom(11, 0.5, 14, 1, 17, 2.5), "line-opacity": seen } }),
    ...ROADS.map((r) => map(`road_${r.id}_case`, "line", "roads", { minzoom: r.from[0], filter: r.what, layout: round, paint: { "line-color": edge(r), "line-width": zoom(...r.width), "line-opacity": seen } })),
    ...ROADS.map((r) => map(`road_${r.id}_fill`, "line", "roads", { minzoom: r.from[1], filter: r.what, layout: round, paint: { "line-color": c[r.color][1], "line-width": zoom(...narrower(r.width, r.inset, r.from[1])), "line-opacity": r.from[1] === FILL_FROM ? zoom(FILL_FROM, 0, FILL_FULL, seen) : seen } })),
    { id: "building", type: "fill", source: HOUSES_SOURCE, "source-layer": "buildings", minzoom: 14, filter: all(["!", isPoint], ["!=", get("kind"), "building_part"]), paint: { "fill-color": c.house, "fill-outline-color": c.houseEdge, "fill-opacity": zoom(14, 0.45, 15, 1) } },
    map("boundary_country_outline", "line", "boundaries", { minzoom: 6, filter: ["==", get("kind_detail"), 2], paint: { "line-color": c.countryGlow, "line-width": 7, "line-opacity": 0.5 } }),
    map("boundary_country", "line", "boundaries", { filter: ["==", get("kind_detail"), 2], paint: { "line-color": c.country, "line-width": zoom(3, 0.9, 6, 1.5) } }),
  ];
}

/** Interstates (US:I), US highways (US:US) and states' own (US:OK), not a county's (US:FL:Pinellas). */
const STATEWIDE: Json = ["<=", ["length", ["coalesce", get("network"), "none at all"]], 5];

function names(c: Colors, lang: "en" | "es"): Layer[] {
  const name = nameIn(lang);
  const text = (id: string, from: string, minzoom: number, maxzoom: number | undefined, filter: Json, layout: Record<string, unknown>, color: Json, paint: Record<string, unknown> = {}): Layer => ({
    id,
    type: "symbol",
    source: MAP_SOURCE,
    "source-layer": from,
    minzoom,
    ...(maxzoom && { maxzoom }),
    filter,
    layout: { "text-field": name, "text-font": MEDIUM, "text-max-width": 8, ...layout },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.2, ...paint },
  });
  const along = { "symbol-placement": "line", "text-max-angle": 35, "text-padding": 4 };
  // A road cut by a tile's edge gets its first name half of this from there. With MapLibre's own 250, many of a downtown's
  // main roads had none for lack of room; 140 names the most of them, closer together none are won and names get in each other's way.
  const often = { ...along, "symbol-spacing": 140 };
  // Our own tiles only have a street's local name, and most who look can't read Arabic or Japanese: those come close in.
  // CARTO's tiles, told by their sort_rank, are drawn as ever. The letter before U+0370 counts, as in Honolulu's ʻOlohana
  // Street, the longer Latin ones of Vietnam's names, and what a name may begin with: ’ “.
  const street: Json = ["string", get("name"), ""];
  const legible: Json = ["any", ["has", "sort_rank"], [">=", ["zoom"], 17], ["<", street, "\u0370"], all([">=", street, "\u1e00"], ["<", street, "\u1f00"]), all([">=", street, "\u2010"], ["<", street, "\u2020"])];
  const water = { "text-font": ITALIC };
  const plate = { "text-halo-width": 0, "icon-color": c.plate, "icon-halo-color": c.plateName, "icon-halo-width": 0.8 };
  // Creeks wind more than roads: held to a road's bends, none of eighteen in four views of Kentucky had its name.
  const winding = { "text-max-angle": 80, "symbol-spacing": 100 };
  // As clear as a street's name (NAME_ON_LINE in ../map/style): what is what shows in size, spacing and slant, not in being pale, or it sinks in the rain.
  const clear = { "text-halo-width": 2 };
  const wet = { "text-halo-color": c.waterHalo, ...clear };
  const wetAfar = { "text-color": ["step", ["zoom"], c.waterAfar, 11, c.waterName], "text-halo-color": c.waterHalo, "text-halo-width": zoom(10.5, 1, 11, 2) };
  // Places are read over rain, whose colors come through a thin edge: small ones were gone where it poured.
  const overRain = { "text-halo-width": 1.8 };
  const locality = (...detail: string[]) => all(is("kind", "locality"), is("kind_detail", ...detail));
  // Where names compete for room the place with more people wins, and a county seat counts for a quarter more.
  // The tiles of the first four zooms say how big a place is only by its rank.
  const biggest = { "symbol-sort-key": ["*", ["coalesce", get("population"), num("population_rank", 0)], ["case", ["has", "capital"], -1.25, -1]] };
  const dotted = { "icon-image": "dot", "icon-size": 0.7, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.5, "text-justify": "auto" };
  const dot = { "icon-color": c.dot, "icon-halo-color": c.halo, "icon-halo-width": 1 };
  const boroughSize = 14;
  const alone: Json = [">=", ["zoom"], DOTS_UNTIL];
  /** A city's name, by how many people it has. */
  const cityAt = (z: number): Json => ["step", num("population_rank", 0), ...[[11.5, 18], [9], [13, 20], [11], [15, 22]].map(([a, b]) => (b ? a! + ((b - a!) * (z - 8)) / 6 : a!))];
  const isCity: Json = is("kind", "locality");
  /** Of the places in CITIES_SOURCE, those due at this zoom. */
  const listed: Json = all([">=", ["zoom"], get("from")], ["<", ["zoom"], get("until")]);
  const stately = { "text-font": BOLD, "text-transform": "uppercase", "text-letter-spacing": 0.08, "text-max-width": 9, "text-variable-anchor": ["center", "top", "bottom", "left", "right"], "text-radial-offset": 1.2 };
  const farCities: Layer = {
    id: "place_city_far", type: "symbol", source: CITIES_SOURCE, minzoom: 3, maxzoom: BOROUGH_ZOOM.tiles, filter: all(listed, not(is("kind", "island")), not(is("kind", "park"))),
    layout: { ...dotted, "symbol-sort-key": num("order", 0), "icon-image": ["case", isCity, "dot", ""], "text-field": nameIn(lang), "text-font": BOLD, "text-max-width": 9, "text-size": zoom(4, 11, 7, 12, 10, 12, 12, boroughSize), "text-transform": ["case", isCity, "none", "uppercase"], "text-letter-spacing": ["case", isCity, 0, 0.08] },
    paint: { "text-color": ["case", is("kind", "region"), c.stateName, c.city], "text-halo-color": c.halo, "text-halo-width": 1.2, ...dot },
  };
  // A filter knows only the zoom of the tile, so whole numbers. A place the tiles bring early for being alone out there
  // (Nome, Juneau, Fargo) is let in however small it is; around it there's room, and where there isn't, the bigger one wins.
  const byTile: Json = ["any",
    [">=", ["zoom"], 8],
    ["<=", num("min_zoom", 0), ["step", ["zoom"], 3, 4, 4, 5, 5, 6, 6]],
    all(["<=", num("min_zoom", 0), ["step", ["zoom"], 4, 4, 5, 6, 7, 7, 8]], [">=", num("population_rank", 0), ["step", ["zoom"], 11, 5, 10, 6, 7, 7, 5]]),
    all(["has", "capital"], [">=", ["zoom"], 7]),
  ];
  /** What somebody entered as a hamlet and isn't one: a ship in Miami, a monument beside it, an office park in New Jersey. */
  const odd: Json = ["any", ...["HMS ", "Torch of ", "Business District"].map((part) => ["in", part, ["string", get("name"), ""]])];
  /** As big as a city of its own: Brooklyn. */
  const isBorough: Json = all(is("kind_detail", "suburb"), [">=", num("population_rank", 0), 10]);
  /** Those of farCities only from where that one stops. And Tijuana, which has more people, would keep San Diego off the map. */
  const untilThen: Json = [">=", ["zoom"], ["match", ["get", "name"], ...Object.entries(FAR_CITIES).flatMap(([name, [, , until]]) => [name, until]), "Tijuana", 7, 0]];
  return [
    { id: "housenumber", type: "symbol", source: NUMBERS_SOURCE, "source-layer": "housenumber", minzoom: 16.5, layout: { "text-field": get("n"), "text-font": MEDIUM, "text-size": zoom(16.5, 9, 19, 12), "text-padding": 3 }, paint: { "text-color": c.number, "text-halo-color": c.halo, "text-halo-width": 1 } },
    text("roadname_minor", "roads", 15.5, undefined, all(["has", "name"], legible, is("kind", "minor_road")), { ...along, "text-field": get("name"), "text-size": zoom(15.5, 9.5, 18, 12) }, c.roadName),
    text("roadname_sec", "roads", 14, undefined, all(["has", "name"], legible, is("kind_detail", "secondary", "tertiary")), { ...often, "text-field": get("name"), "text-size": zoom(14, 9.5, 18, 12.5) }, c.roadName),
    text("roadname_pri", "roads", 13, undefined, all(["has", "name"], legible, is("kind_detail", "primary", "trunk")), { ...often, "text-field": get("name"), "text-size": zoom(13, 10, 18, 13) }, c.roadName),
    text("roadname_mot", "roads", 13, undefined, all(["has", "name"], legible, is("kind", "highway"), not(link)), { ...often, "text-field": get("name"), "text-size": zoom(13, 10, 18, 13) }, c.roadName),
    text("waterway_label", "water", 11, undefined, all(isLine, ["has", "name"], is("kind", "river", "canal", "stream")), { ...water, ...along, ...winding, "text-size": zoom(11, 10, 16, 12.5) }, c.waterName, wet),
    text("watername_lake", "water", 7, undefined, all(isPoint, ["has", "name"], not(is("kind", "ocean", "sea", "swimming_pool", "fountain"))), { ...water, "text-size": zoom(7, 10, 14, 12, 17, 14) }, c.waterName, wetAfar),
    text("poi_place", "pois", 14, undefined, all(["has", "name"], is("kind", ...OPEN, ...SIGHTS), ["<=", num("min_zoom", 0), ["zoom"]], ["any", not(is("kind", "attraction")), [">=", ["zoom"], 15]]), { "text-size": zoom(14, 9.5, 18, 11.5), "text-padding": 8 }, c.place, clear),
    text("poi_open", "pois", 10, 14, all(["has", "name"], is("kind", ...OPEN), ["<=", num("min_zoom", 0), ["zoom"]]), { "text-size": zoom(10, 9.5, 14, 10.5), "text-padding": 12, "symbol-sort-key": num("min_zoom", 0) }, c.place, clear),
    { ...text("poi_far", "", PARK_ZOOM.from, PARK_ZOOM.tiles, all(is("kind", "park"), [">=", ["zoom"], get("from")], ["<", ["zoom"], get("until")]), { "text-size": 10, "text-padding": 12 }, c.place, clear), source: CITIES_SOURCE, "source-layer": undefined },
    text("road_number_far", PLATES, 8, undefined, ["has", "shield_text"], { "text-field": get("shield_text"), "text-padding": 12, "icon-padding": 12, "text-font": BOLD, "text-size": zoom(7.5, 9, 14, 10), "icon-image": "us", "icon-text-fit": "both", "icon-text-fit-padding": [1, 3, 1, 3] }, c.plateName, plate),
    { ...text("road_number", "roads", 7.5, 16, all(["has", "shield_text"], ["any", is("kind", "highway"), is("kind_detail", "trunk", "primary")], not(link), STATEWIDE, ["any", is("network", "US:I"), all(is("network", "US:US"), [">=", ["zoom"], 8]), all(is("kind", "highway"), [">=", ["zoom"], 9]), [">=", ["zoom"], 10]]), {
      "symbol-placement": "line", "symbol-spacing": 200, "text-rotation-alignment": "viewport", "icon-rotation-alignment": "viewport", "text-padding": 12, "icon-padding": 12,
      "text-field": get("shield_text"), "symbol-sort-key": ["match", get("network"), "US:I", 0, "US:US", 1, 2],
      "text-font": BOLD, "text-size": zoom(7.5, 9, 14, 10), "icon-image": ["match", get("network"), "US:I", "interstate", "US:US", "us", "plate"], "icon-text-fit": "both", "icon-text-fit-padding": [1, 3, 1, 3],
    }, c.plateName, plate) },
    // The districts with the most people first, and a whole quarter before one neighborhood of it.
    text("place_suburb", "places", 12, 17, all(is("kind", "neighbourhood", "macrohood"), not(isBorough)), { "symbol-sort-key": ["-", ["case", is("kind", "macrohood"), 0, 0.5], num("population_rank", 0)], "text-size": zoom(12, 9.5, 16, 12.5), "text-letter-spacing": 0.05, "text-transform": "uppercase", "text-padding": 6 }, c.suburb, clear),
    // Single farms and named spots only close in: Norway has dozens to a valley, and in a city they're a plaza or a junction.
    text("place_village", "places", NAMES_ALONE, 16, all(alone, locality("village", "hamlet", "isolated_dwelling", "locality"), ["any", is("kind_detail", "village"), [">=", ["zoom"], 16], all(is("kind_detail", "hamlet"), not(odd))], ["any", [">=", ["zoom"], 13], not(is("name", ...BLOCKS))]), { "text-size": zoom(10, 10.5, 13, ["case", is("kind_detail", "village"), 12, 11], 16, ["case", is("kind_detail", "village"), 14, 12]), ...biggest }, c.village, overRain),
    text("place_town", "places", NAMES_ALONE, 15, all(alone, locality("town")), { "text-font": BOLD, "text-size": zoom(8, 10.5, 11, 12.5, 14, 16), ...biggest }, c.town_, overRain),
    text("place_borough", "places", BOROUGH_ZOOM.tiles, BOROUGH_ZOOM.until, isBorough, { "text-font": BOLD, "text-size": zoom(BOROUGH_ZOOM.tiles, boroughSize, 15, 18), "text-letter-spacing": 0.08, "text-transform": "uppercase", ...biggest }, c.city, clear),
    // Under the cities, which stay where they are: a state's name can move aside in its state. ../map/dress puts it under
    // the warnings too, and from where these are, nobody needs the country's own name.
    text("place_state", "places", 4, 9, all(is("kind", "region"), [">=", ["zoom"], ["match", ["get", "name"], ["Maryland", "New Jersey", "Rhode Island"], 5, 0]]), { ...stately, "text-size": zoom(4, 9.5, 7, 13.5) }, c.stateName, overRain),
    { id: "place_island", type: "symbol", source: CITIES_SOURCE, minzoom: 5, maxzoom: 13, filter: all(listed, is("kind", "island")), layout: { "text-field": name, ...stately, "text-size": zoom(5, 9.5, 9, 13) }, paint: { "text-color": c.stateName, "text-halo-color": c.halo, ...overRain } },
    text("place_city_dot", "places", 3, undefined, all(not(alone), isCity, is("kind_detail", "city", "town", "village"), byTile, untilThen), { ...dotted, ...biggest, "text-font": ["case", is("kind_detail", "village"), ["literal", MEDIUM], ["literal", BOLD]], "text-size": zoom(4, 11, 7, 12, DOTS_UNTIL, ["match", get("kind_detail"), "city", cityAt(DOTS_UNTIL), "town", 12.2, 10.8]) }, ["case", is("kind_detail", "city"), c.city, c.town_], { ...dot, "icon-opacity": zoom(DOTS_UNTIL - 1, 1, DOTS_UNTIL, 0), "text-halo-width": zoom(5, 1.2, 8, 1.8) }),
    farCities,
    text("place_city", "places", NAMES_ALONE, 15, all(alone, locality("city")), { "text-font": BOLD, "text-size": zoom(DOTS_UNTIL, cityAt(DOTS_UNTIL), 14, cityAt(14)), ...biggest }, c.city),
    text("watername_ocean", "water", 0, undefined, all(isPoint, ["has", "name"], is("kind", "ocean", "sea")), { ...water, "text-size": zoom(0, 12, 4, 15), "text-letter-spacing": 0.1, "text-max-width": 6 }, c.waterName, wetAfar),
    text("place_country", "places", 2, 8, all(is("kind", "country"), ["any", not(is("name", "United States")), ["<", ["zoom"], 4]]), { "text-font": BOLD, "text-size": zoom(2, 10, 6, 14), "text-transform": "uppercase", "text-letter-spacing": 0.05, "text-max-width": 6, "symbol-sort-key": ["-", 0, num("population_rank", 0)] }, c.countryName),
  ];
}

const farPlaces = () => [
  ...Object.entries(FAR_CITIES).map(([name, [lon, lat, until, people, but]]) => ({ kind: "locality", name, from: but?.from ?? 3, until, people, order: but?.first ? -1e6 : -people, ...(but?.en && { "name:en": but.en }), ...(FAR_IN_SPANISH[name] && { "name:es": FAR_IN_SPANISH[name] }), at: [lon, lat] })),
  ...Object.entries(FAR_PARKS).map(([name, at]) => ({ kind: "park", name, from: PARK_ZOOM.from, until: PARK_ZOOM.tiles, at })),
  { kind: "region", ...PUERTO_RICO },
  ...Object.entries(ISLANDS).map(([name, [lon, lat, from, until]]) => ({ kind: "island", name, from, until, at: [lon, lat] })),
  ...Object.entries(BOROUGHS).map(([name, at]) => ({ kind: "neighbourhood", name, from: BOROUGH_ZOOM.from, until: BOROUGH_ZOOM.tiles, at })),
].map(({ at, ...properties }) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: at } }));

export interface OwnStyle {
  look: OwnLook;
  lang: "en" | "es";
  /** Where this app's own files are: https://app.stormcentralwx.com, or the app's inside the Android app. */
  origin: string;
}

export function ownStyle({ look, lang, origin }: OwnStyle): StyleSpecification {
  const c = COLORS[look];
  const file = (font: string, letters: string) => `${origin}${FONT_FOLDER}/montserrat-${letters}-${font}.woff2`;
  return {
    version: 8,
    name: `Storm Central ${look}`,
    sprite: `${origin}${FONT_FOLDER}/marks-2`,
    "font-faces": Object.fromEntries(Object.entries(FONT_FILES).map(([name, font]) => [name, Object.entries(LETTERS).map(([letters, range]) => ({ url: file(font, letters), "unicode-range": range }))])),
    sources: {
      [MAP_SOURCE]: { type: "vector", tiles: ["own-map://map/{z}/{x}/{y}"], minzoom: 0, maxzoom: MAP_MAX_ZOOM, attribution: OSM_CREDIT },
      [CITIES_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: farPlaces() } },
      [HOUSES_SOURCE]: { type: "vector", tiles: ["own-map://houses/{z}/{x}/{y}"], minzoom: HOUSES_ZOOM, maxzoom: HOUSES_ZOOM, attribution: OVERTURE_CREDIT },
      [NUMBERS_SOURCE]: { type: "vector", tiles: ["own-map://numbers/{z}/{x}/{y}"], minzoom: HOUSES_ZOOM, maxzoom: HOUSES_ZOOM, attribution: OVERTURE_CREDIT },
    },
    layers: [...ground(c), ...names(c, lang)],
  } as unknown as StyleSpecification;
}
