/**
 * The map's look, chosen by the person (components/map/map-style-controls):
 * which basemap, terrain shading and 3D terrain, and how the basemap's own
 * borders, roads, labels, water and land are drawn under the radar.
 *
 * The basemaps (CARTO, or MapTiler with a key) are vector styles on the
 * OpenMapTiles schema, so their layers can be sorted into groups by the data
 * they draw (`source-layer` and the classes in their filters) rather than by
 * id. `basemapOps` turns a style and the basemap's original layers into the
 * paint and layout values to set; every value is worked out from the
 * original, so switching something back restores the basemap as it was.
 * Pure; the map side is components/map/basemap-style.tsx.
 */
import type { Theme } from "../theme";
import type { Need } from "../needs";
import { PHOTO_ENDS, PHOTO_GROUND, SATELLITE_MAP_LABELS, satelliteMapPlan } from "../radar/satellite-map";

export type BasemapId = "auto" | "dark" | "light" | "streets";
export const BASEMAPS: readonly BasemapId[] = ["auto", "dark", "light", "streets"];

export interface LineStyle {
  show: boolean;
  /** null: the basemap's own colour. */
  color: string | null;
  /** Times the basemap's own width. */
  width: number;
}

/** County lines: off, from zoom 9 as the basemap draws them, or at every zoom (our own lines below 9). */
export type CountyMode = "off" | "near" | "always";
export interface CountyStyle extends Omit<LineStyle, "show"> {
  show: CountyMode;
}

export type RoadMode = "off" | "major" | "all";

export interface MapStyle {
  basemap: BasemapId;
  /** The ground as it is right now: snow on it, night over it, high rivers (lib/living). */
  living: boolean;
  /** Terrain shading strength, 0 (off) to 1. */
  hillshade: number;
  /** Mountains in 3D on the radar map (tilt with right-drag or two fingers). */
  terrain3d: boolean;
  /** How much taller than life the 3D terrain is drawn. */
  exaggeration: number;
  /** Every building as high as it is, close in (./buildings-3d). */
  buildings3d: boolean;
  countries: LineStyle;
  states: LineStyle;
  counties: CountyStyle;
  /** Highways (motorways, trunk and primary roads) or every road. */
  roads: RoadMode;
  roadColor: string | null;
  water: string | null;
  land: string | null;
  /** Parks, woods and land use. */
  landcover: boolean;
  buildings: boolean;
  placeLabels: boolean;
  roadLabels: boolean;
  waterLabels: boolean;
  /** Points of interest, airports, peaks and house numbers. */
  poiLabels: boolean;
  /** Times the basemap's own label size. */
  labelSize: number;
  /** Close in, thin lines of the streets and houses over the radar (./street-lines). */
  streetLines: boolean;
}

const LINE: LineStyle = { show: true, color: null, width: 1 };

export const DEFAULT_MAP_STYLE: MapStyle = {
  basemap: "auto",
  living: false,
  hillshade: 0,
  terrain3d: false,
  exaggeration: 1.5,
  buildings3d: false,
  countries: { ...LINE },
  states: { ...LINE },
  counties: { show: "near", color: null, width: 1 },
  roads: "all",
  roadColor: null,
  water: null,
  land: null,
  landcover: true,
  buildings: true,
  placeLabels: true,
  roadLabels: true,
  waterLabels: true,
  poiLabels: true,
  labelSize: 1,
  streetLines: true,
};

export const LIMITS = {
  width: [0.5, 3],
  labelSize: [0.8, 1.6],
  exaggeration: [1, 3],
} as const;

/** The shading 3D terrain comes with: mountains in the map's one flat colour can't be seen, however high they stand. */
export const SHADE_WITH_3D = 0.5;
/** The least shading in 3D: the slider stops here while it's on. */
export const LEAST_SHADE_IN_3D = 0.1;
/** What some of these settings can't be seen without. */
export const NEEDS: readonly Need<MapStyle>[] = [{ id: "terrain3d", isOn: (s) => s.terrain3d, isMet: (s) => s.hillshade >= LEAST_SHADE_IN_3D, turnOn: { hillshade: SHADE_WITH_3D } }];

const clamp = (n: unknown, [lo, hi]: readonly [number, number], fallback: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback);
const isColor = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const color = (c: unknown) => (isColor(c) ? c.toLowerCase() : null);
const bool = (b: unknown, fallback: boolean) => (typeof b === "boolean" ? b : fallback);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => (values.includes(v as T) ? (v as T) : fallback);

function line(raw: unknown, fallback: LineStyle): LineStyle {
  const l = (raw ?? {}) as Partial<LineStyle>;
  return { show: bool(l.show, fallback.show), color: color(l.color), width: clamp(l.width, LIMITS.width, fallback.width) };
}

/** A saved or shared style made whole and safe: known values only, defaults for the rest. */
export function normalizeMapStyle(raw: unknown): MapStyle {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof MapStyle, unknown>>;
  const d = DEFAULT_MAP_STYLE;
  const c = (s.counties ?? {}) as Partial<CountyStyle>;
  const terrain3d = bool(s.terrain3d, d.terrain3d);
  const hillshade = clamp(s.hillshade, [0, 1], d.hillshade);
  return {
    basemap: oneOf(s.basemap, BASEMAPS, d.basemap),
    living: bool(s.living, d.living),
    // Styles saved or shared before 3D terrain turned the shading on by itself can have one without the other.
    hillshade: terrain3d && hillshade < LEAST_SHADE_IN_3D ? SHADE_WITH_3D : hillshade,
    terrain3d,
    exaggeration: clamp(s.exaggeration, LIMITS.exaggeration, d.exaggeration),
    buildings3d: bool(s.buildings3d, d.buildings3d),
    countries: line(s.countries, d.countries),
    states: line(s.states, d.states),
    counties: { show: oneOf(c.show, ["off", "near", "always"] as const, d.counties.show), color: color(c.color), width: clamp(c.width, LIMITS.width, d.counties.width) },
    roads: oneOf(s.roads, ["off", "major", "all"] as const, d.roads),
    roadColor: color(s.roadColor),
    water: color(s.water),
    land: color(s.land),
    landcover: bool(s.landcover, d.landcover),
    buildings: bool(s.buildings, d.buildings),
    placeLabels: bool(s.placeLabels, d.placeLabels),
    roadLabels: bool(s.roadLabels, d.roadLabels),
    waterLabels: bool(s.waterLabels, d.waterLabels),
    poiLabels: bool(s.poiLabels, d.poiLabels),
    labelSize: clamp(s.labelSize, LIMITS.labelSize, d.labelSize),
    // A style saved before there were any: who had turned the roads off gets no streets either.
    streetLines: bool(s.streetLines, s.roads !== "off"),
  };
}

// ── Basemaps ────────────────────────────────────────────────────────────────

/** The basemap on screen: "auto" follows the app's theme. */
export function resolveBasemap(id: BasemapId, theme: Theme): Exclude<BasemapId, "auto"> {
  return id === "auto" ? theme : id;
}

export const isDarkBasemap = (id: Exclude<BasemapId, "auto">) => id === "dark";

/** Style URL: MapTiler's when a key is configured, otherwise CARTO's free basemaps. */
export function basemapUrl(id: Exclude<BasemapId, "auto">, maptilerKey?: string): string {
  if (maptilerKey) return `https://api.maptiler.com/maps/${id === "streets" ? "streets-v2" : `dataviz-${id}`}/style.json?key=${maptilerKey}`;
  const name = id === "dark" ? "dark-matter" : id === "light" ? "positron" : "voyager";
  return `https://basemaps.cartocdn.com/gl/${name}-gl-style/style.json`;
}

/**
 * The OLED pass on the dark basemap: the land pulled to near-black. The water stays a dark blue one can tell from it: people
 * find themselves by coasts, lakes and rivers first. Radar's lightest rain is a far lighter, grayer blue.
 */
export const DARK_LAND = "#030406";
export const DARK_WATER = "#0d1e30";

/** MapLibre looks for its worker beside its own file, which the bundler moves: this is the copy we serve (scripts/). */
export const mapWorkerUrl = (version: string) => `/vendor/maplibre-gl-worker.mjs?v=${version}`;

/** What a basemap paints under everything else: a map that's still coming has that colour already. */
export const GROUNDS: Record<Exclude<BasemapId, "auto">, string> = { light: "#fafaf8", dark: DARK_LAND, streets: "#fbf8f3" };
export const groundOf = (id: Exclude<BasemapId, "auto">, style: MapStyle) => style.land ?? GROUNDS[id];

// ── Terrain ─────────────────────────────────────────────────────────────────

/**
 * Elevation tiles: the AWS Open Data terrain tiles (Mapzen's Terrarium
 * encoding; SRTM, USGS 3DEP, GMTED and others). Free, no key, CORS open.
 * They go to zoom 15; 12 is plenty for shading and 3D under weather and
 * keeps the tile count down. The map gets them cleaned (./elevation), and
 * shades them by ./shading.
 */
export const TERRAIN_SOURCE = {
  type: "raster-dem",
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 12,
  attribution: "Terrain: Mapzen Terrain Tiles on AWS (SRTM, USGS 3DEP, GMTED, ETOPO1)",
} as const;

/** The map can be tilted and turned: there is something standing on it. */
export const tilts = (s: Pick<MapStyle, "terrain3d" | "buildings3d">) => s.terrain3d || s.buildings3d;
/** How far the map tilts in 3D. More shows the horizon and asks every feed for a far bigger area; a little over 60, MapLibre takes coarser tiles far away, up to 60 % fewer. Down to the horizon: ./horizon. */
export const MAX_PITCH = 60.5;
/** And that far close in, with a mouse: to the horizon (./horizon). */
export const HORIZON_PITCH = 70;
/** The tilt 3D starts at, so turning it on shows something. */
export const START_PITCH = 50;

// ── Sorting basemap layers into groups ──────────────────────────────────────

export type LayerGroup =
  | "land"
  | "water"
  | "waterways"
  | "landcover"
  | "buildings"
  | "countries"
  | "states"
  | "counties"
  | "roadsMajor"
  | "roadsMinor"
  | "placeLabels"
  | "roadLabels"
  | "waterLabels"
  | "poiLabels";

/** The parts of a style layer this module reads and writes. */
export interface BaseLayer {
  id: string;
  type: string;
  source?: string;
  "source-layer"?: string;
  filter?: unknown;
  minzoom?: number;
  maxzoom?: number;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}

const MAJOR_ROADS = new Set(["motorway", "trunk", "primary"]);
/**
 * Protomaps' road layers (CARTO's styles since they moved to its tiles) say what they draw in their ids:
 * road_mot_…, tunnel_trunk_…, bridge_pri_… are major. Their filters, full of negations, don't say it plainly.
 */
const MAJOR_ROAD_ID = /(^|_)(mot|motorway|trunk|pri|primary|highway)(_|$)/;

/** Values a filter compares `key` with, in legacy (["==", "class", "x"]) or expression (["==", ["get", "class"], "x"]) syntax. */
export function filterValues(filter: unknown, key: string): (string | number)[] {
  const out: (string | number)[] = [];
  const isKey = (x: unknown) => x === key || (Array.isArray(x) && x[0] === "get" && x[1] === key);
  const lit = (x: unknown): unknown[] => (Array.isArray(x) ? (x[0] === "literal" && Array.isArray(x[1]) ? x[1] : x) : [x]);
  const take = (xs: unknown[]) => {
    for (const x of xs) if (typeof x === "string" || typeof x === "number") out.push(x);
  };
  const walk = (f: unknown) => {
    if (!Array.isArray(f)) return;
    const [op, a, ...rest] = f;
    if (typeof op !== "string") return;
    if (["==", "<=", "<", ">=", ">"].includes(op) && isKey(a)) take([rest[0]]);
    else if (op === "in" && isKey(a)) take(rest.length === 1 ? lit(rest[0]) : rest);
    else if (op === "match" && isKey(a)) {
      // ["match", input, labels, output, ..., fallback]: the labels whose output isn't false.
      for (let i = 0; i + 1 < rest.length; i += 2) if (rest[i + 1] !== false) take(lit(rest[i]));
    } else for (const x of f.slice(1)) walk(x);
  };
  walk(filter);
  return out;
}

const roleOf = (id: string) => (/case|casing|outline/i.test(id) ? "casing" : "fill");

/**
 * Which group a basemap layer belongs to, or null for layers this module leaves alone. Two tile schemas:
 * OpenMapTiles (MapTiler, CARTO's older tiles: place, transportation, boundary…) and Protomaps (CARTO's
 * tiles now: places, roads, boundaries, buildings, pois, landuse, water).
 */
export function layerGroup(layer: BaseLayer): LayerGroup | null {
  const sl = layer["source-layer"] ?? "";
  if (layer.type === "background") return "land";
  if (layer.type === "symbol") {
    if (sl === "place" || sl === "places" || layer.id === "place_city_far" || layer.id === "place_island") return "placeLabels";
    if (sl === "transportation_name" || sl === "roads" || sl === "plates") return "roadLabels";
    if (sl === "water_name" || sl === "waterway" || sl === "water") return "waterLabels";
    if (["poi", "pois", "aerodrome_label", "housenumber", "buildings", "mountain_peak"].includes(sl) || layer.id === "poi_far") return "poiLabels";
    return null;
  }
  switch (sl) {
    case "boundaries": {
      if (layer.type !== "line") return null;
      const kinds = filterValues(layer.filter, "kind").map(String);
      if (kinds.includes("county") || /county/.test(layer.id)) return "counties";
      if (kinds.includes("region") || /state|region/.test(layer.id)) return "states";
      return "countries";
    }
    case "roads":
      return layer.type === "line" ? (MAJOR_ROAD_ID.test(layer.id) ? "roadsMajor" : "roadsMinor") : null;
    case "boundary": {
      if (layer.type !== "line") return null;
      const levels = filterValues(layer.filter, "admin_level").filter((v): v is number => typeof v === "number");
      const level = levels.length ? Math.min(...levels) : 2;
      return level <= 2 ? "countries" : level <= 4 ? "states" : "counties";
    }
    case "transportation": {
      if (layer.type !== "line") return null;
      const classes = filterValues(layer.filter, "class").map(String);
      return classes.some((c) => MAJOR_ROADS.has(c)) ? "roadsMajor" : "roadsMinor";
    }
    case "aeroway":
      return "roadsMinor";
    case "water":
      return layer.type === "fill" ? "water" : layer.type === "line" ? "waterways" : null;
    case "waterway":
      return layer.type === "line" ? "waterways" : null;
    case "landcover":
    case "landuse":
    case "park":
      return "landcover";
    case "building":
    case "buildings":
      return "buildings";
    default:
      return null;
  }
}

// ── Scaling zoom-dependent sizes ────────────────────────────────────────────

/**
 * A size property times `k`: plain numbers, legacy zoom functions ({stops})
 * and zoom curves (["interpolate"/"step", …, ["zoom"], …]) have their outputs
 * scaled; other expressions are wrapped in ["*", …] (allowed where no zoom
 * input is involved). Undefined (the property's default) becomes
 * `fallback × k`.
 */
export function scaleSize(value: unknown, k: number, fallback: number): unknown {
  if (k === 1) return value;
  const mul = (n: unknown) => (typeof n === "number" ? Math.round(n * k * 1000) / 1000 : n);
  if (value === undefined || value === null) return mul(fallback);
  if (typeof value === "number") return mul(value);
  if (Array.isArray(value)) {
    const [op] = value;
    if (op === "interpolate" || op === "interpolate-hcl" || op === "interpolate-lab") {
      // [op, interpolation, input, stop, output, stop, output, …]
      return value.map((x, i) => (i >= 3 && (i - 3) % 2 === 1 ? scaleSize(x, k, fallback) : x));
    }
    if (op === "step") {
      // ["step", input, output, stop, output, …]
      return value.map((x, i) => (i >= 2 && (i - 2) % 2 === 0 ? scaleSize(x, k, fallback) : x));
    }
    return JSON.stringify(value).includes('["zoom"]') ? value : ["*", value, k];
  }
  if (typeof value === "object" && Array.isArray((value as { stops?: unknown }).stops)) {
    const fn = value as { stops: [unknown, unknown][] };
    return { ...fn, stops: fn.stops.map(([z, v]) => [z, mul(v)]) };
  }
  return value;
}

// ── What to set on the basemap ──────────────────────────────────────────────

/**
 * CARTO's newer styles draw state lines only from zoom 6, though their tiles have them farther out: on the radar's
 * first zoom out they'd be gone. The same filter without that limit (a filter with no such part is kept as it is).
 */
export function statesWhenZoomedOut(filter: unknown): unknown {
  if (!Array.isArray(filter)) return filter;
  const [op, ...parts] = filter as [unknown, ...unknown[]];
  if (op === "any") return [op, ...parts.map(statesWhenZoomedOut)];
  if (op !== "all" || !filterValues(filter, "kind_detail").includes(4)) return filter;
  const fromZoom = (p: unknown) => Array.isArray(p) && (p[0] === ">=" || p[0] === ">") && Array.isArray(p[1]) && p[1][0] === "zoom";
  const rest = parts.filter((p) => !fromZoom(p));
  return rest.length === parts.length ? filter : rest.length === 1 ? rest[0] : [op, ...rest];
}

/**
 * Zoomed out, a road is only its outline: the layer that fills it in starts closer in. Until there the outline takes
 * the road's colour, then goes back to its own. Undefined when it always has its fill, or its colour can't be split.
 */
function outlineColor(layer: BaseLayer, fill: BaseLayer | undefined, color: string): unknown {
  const from = fill?.minzoom ?? 0;
  if (!fill || from <= (layer.minzoom ?? 0)) return undefined;
  const own = layer.paint?.["line-color"];
  const stops: [number, unknown][] | undefined = typeof own === "string" ? [[from, own]] : own && !Array.isArray(own) && typeof own === "object" ? (own as { stops?: [number, unknown][] }).stops : undefined;
  if (!stops?.length) return undefined;
  const last = stops.filter(([z]) => z <= from).at(-1) ?? stops[0]!;
  return { stops: [[from - 0.01, color], [from, last[1]], ...stops.filter(([z]) => z > from)] };
}

/** From this zoom the satellite map's pictures get sharp enough for houses (../radar/satellite-map); the roads over them have given way by the second one. */
const OVER_PHOTOS = [12, 13.5] as const;
/** How much of a road still shows over the pictures close in; a color somebody picked has to be told apart. */
const SEE_THROUGH = { roadsMajor: 0.3, roadsMinor: 0.18 } as const;
const PICKED = 1.7;
/** Once the pictures give way, a road shows so many times as much. */
const PAST_PHOTOS = 2.2;

const isZoom = (x: unknown) => Array.isArray(x) && x[0] === "zoom";

/**
 * A paint value as the basemap has it up to OVER_PHOTOS, then on to `stops`. `fallback` is the property's default.
 * Undefined when the value depends on the zoom in a way that can't be cut in two.
 */
export function thenCloseIn(value: unknown, fallback: number | string, stops: readonly (readonly [number, unknown])[]): unknown {
  const [from] = OVER_PHOTOS;
  const own = value ?? fallback;
  if (Array.isArray(own)) {
    if (own[0] !== "interpolate" || !isZoom(own[2])) return JSON.stringify(own).includes('["zoom"]') ? undefined : ["interpolate", ["linear"], ["zoom"], from, own, ...stops.flat()];
    const far: unknown[] = [];
    for (let i = 3; i + 1 < own.length; i += 2) if ((own[i] as number) < from) far.push(own[i], own[i + 1]);
    if (!far.length) far.push(from - 1, own[4]);
    return [...own.slice(0, 3), ...far, from, far.at(-1), ...stops.flat()];
  }
  if (typeof own === "object") {
    const fn = own as { stops?: [number, unknown][]; property?: string };
    if (!Array.isArray(fn.stops) || fn.property) return undefined;
    const far = fn.stops.filter(([z]) => z < from);
    return { ...fn, stops: [...far, [from, (far.at(-1) ?? fn.stops[0]!)[1]], ...stops] };
  }
  return { stops: [[from, own], ...stops] };
}

/** A road's width with everything past OVER_PHOTOS' first zoom made thinner. */
export function thinCloseIn(value: unknown, k: number): unknown {
  const [from] = OVER_PHOTOS;
  if (Array.isArray(value)) return value[0] === "interpolate" && isZoom(value[2]) ? value.map((x, i) => (i > 3 && i % 2 === 0 && (value[i - 1] as number) > from ? scaleSize(x, k, LINE_DEFAULT_WIDTH) : x)) : value;
  const fn = value as { stops?: [number, unknown][] } | null | undefined;
  return Array.isArray(fn?.stops) ? { ...fn, stops: fn.stops.map(([z, w]) => [z, z > from && typeof w === "number" ? w * k : w]) } : value;
}

/** Over the satellite map's pictures close in, a road is a thin line one can see through. Its outline goes where its fill is drawn. */
function roadOverPhotos(layer: BaseLayer, group: "roadsMajor" | "roadsMinor", color: unknown, picked: string | null, byId: ReadonlyMap<string, BaseLayer>): Record<string, unknown> {
  const [, to] = OVER_PHOTOS;
  const see = SEE_THROUGH[group] * (picked ? PICKED : 1);
  const own = layer.paint?.["line-opacity"];
  const fillFrom = roleOf(layer.id) === "fill" ? Infinity : (byId.get(fillIdOf(layer.id))?.minzoom ?? 0);
  const past: [number, number][] = [[PHOTO_ENDS[0], see], [PHOTO_ENDS[1], Math.min(1, Math.round(see * PAST_PHOTOS * 100) / 100)]];
  const stops: [number, number][] = fillFrom === Infinity ? [[to, see], ...past] : fillFrom <= to ? [[to, 0]] : [[to, see], [fillFrom - 0.01, see], [fillFrom, 0]];
  return {
    "line-color": thenCloseIn(color, "#000000", [[to, picked ?? "#ffffff"]]) ?? color,
    "line-opacity": thenCloseIn(own, 1, stops) ?? thenCloseIn(1, 1, stops),
    "line-width": thinCloseIn(layer.paint?.["line-width"], 0.5),
  };
}

/** A street's name while its line runs under it over the radar: the halo has to cover the line, and the basemap's own dim gray is lost on radar colors. */
const NAME_ON_LINE = {
  dark: { "text-color": "#d3dae5", "text-halo-color": "#05070b", "text-halo-width": 2 },
  light: { "text-color": "#333d4b", "text-halo-color": "#ffffff", "text-halo-width": 2 },
  photo: { "text-color": "#ffffff", "text-halo-color": "#05070b", "text-halo-width": 2 },
} as const;

/** Places smaller than a town, by their layer: place_suburb, place_hamlet, place_neighbourhood. */
const SMALL_PLACE = /suburb|neighbou?rhood|village|hamlet/i;

/** Layer ids that tell a road's fill from its outline: road_mot_case_noramp goes with road_mot_fill_noramp. */
const fillIdOf = (id: string) => id.replace(/_(case|casing)(?=_|$)/, "_fill");

export interface StyleOp {
  id: string;
  /** Only for a layer whose filter changes. */
  filter?: unknown;
  layout: Record<string, unknown>;
  paint: Record<string, unknown>;
}

export interface OpsContext {
  /** The dark basemap (gets the OLED pass). */
  dark: boolean;
  /** The satellite map is under everything: area fills hidden, labels white with a dark halo. */
  satellite: boolean;
  /** The county lines are drawn over the radar (./street-lines): then not here too. */
  countiesOver?: boolean;
}

const LINE_DEFAULT_WIDTH = 1;
const TEXT_DEFAULT_SIZE = 16;

function shown(group: LayerGroup | null, s: MapStyle): boolean {
  switch (group) {
    case "countries":
    case "states":
      return s[group].show;
    case "counties":
      return s.counties.show !== "off";
    case "roadsMajor":
      return s.roads !== "off";
    case "roadsMinor":
      return s.roads === "all";
    case "landcover":
      return s.landcover;
    case "buildings":
      return s.buildings;
    case "placeLabels":
    case "roadLabels":
    case "waterLabels":
    case "poiLabels":
      return s[group];
    default:
      return true;
  }
}

/** Meters over the ground, from where the buildings stand up on. */
const ROOFS = ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 40];
/** Where the tiles have the houses' numbers. */
const NUMBERS = new Set(["housenumber", "buildings"]);

/**
 * The layout and paint values for every basemap layer this module manages,
 * worked out from the basemap's original layers (as the style was loaded).
 * Values that match the original are still listed, so applying the ops
 * after any earlier ones always lands on the right state.
 */
export function basemapOps(layers: readonly BaseLayer[], s: MapStyle, ctx: OpsContext): StyleOp[] {
  const ops: StyleOp[] = [];
  const byId = new Map(layers.map((l) => [l.id, l]));
  // Under the satellite map: its plan says which area fills to hide (lib/radar/satellite-map).
  const satHide = new Set(ctx.satellite ? satelliteMapPlan(layers, new Set(layers.map((l) => l.id))).hide : []);
  for (const layer of layers) {
    const group = layerGroup(layer);
    const satHidden = satHide.has(layer.id);
    if (!group && !satHidden && layer.type !== "symbol") continue;
    const layout: Record<string, unknown> = {};
    const paint: Record<string, unknown> = {};
    const original = (layer.layout?.visibility as string | undefined) ?? "visible";
    layout.visibility = original === "none" || satHidden || !shown(group, s) || (group === "counties" && ctx.countiesOver) ? "none" : "visible";

    const p = layer.paint ?? {};
    if (group === "land") paint["background-color"] = ctx.satellite ? PHOTO_GROUND : s.land ?? (ctx.dark ? DARK_LAND : p["background-color"]);
    if (group === "water") paint["fill-color"] = s.water ?? (ctx.dark ? DARK_WATER : p["fill-color"]);
    if (group === "waterways" && s.water) paint["line-color"] = s.water;
    else if (group === "waterways") paint["line-color"] = p["line-color"];
    // The picture shows a river better than a line beside it.
    if (group === "waterways") paint["line-opacity"] = (ctx.satellite && !s.water && thenCloseIn(p["line-opacity"], 1, [[OVER_PHOTOS[1], 0]])) || p["line-opacity"];
    // A border's soft outline (8 px wide, behind the line) keeps its own look: in the picked colour it'd be a thick blurry band.
    if ((group === "countries" || group === "states" || group === "counties") && roleOf(layer.id) === "fill") {
      const l = s[group];
      paint["line-color"] = l.color ?? p["line-color"];
      paint["line-width"] = scaleSize(p["line-width"], l.width, LINE_DEFAULT_WIDTH);
    }
    if ((group === "roadsMajor" || group === "roadsMinor") && layer.type === "line" && roleOf(layer.id) === "fill") {
      paint["line-color"] = s.roadColor ?? p["line-color"];
    } else if ((group === "roadsMajor" || group === "roadsMinor") && layer.type === "line") {
      paint["line-color"] = (s.roadColor && outlineColor(layer, byId.get(fillIdOf(layer.id)), s.roadColor)) || p["line-color"];
    }
    if ((group === "roadsMajor" || group === "roadsMinor") && layer.type === "line") {
      if (ctx.satellite) Object.assign(paint, roadOverPhotos(layer, group, paint["line-color"], s.roadColor, byId));
      else for (const prop of ["line-opacity", "line-width"]) paint[prop] = p[prop];
    }
    if (layer.type === "symbol") {
      layout["text-size"] = scaleSize(layer.layout?.["text-size"], s.labelSize, TEXT_DEFAULT_SIZE);
      for (const [prop, value] of Object.entries(SATELLITE_MAP_LABELS)) paint[prop] = ctx.satellite ? value : p[prop];
      // The names of water and places close in, and the small ones of a city's districts, lost on its bright roofs: over a photo as over the rain.
      if (ctx.satellite && (group === "waterLabels" || group === "poiLabels" || (group === "placeLabels" && SMALL_PLACE.test(layer.id)))) Object.assign(paint, NAME_ON_LINE.photo);
      if (group === "roadLabels" && s.streetLines) Object.assign(paint, NAME_ON_LINE[ctx.satellite ? "photo" : ctx.dark ? "dark" : "light"]);
    }
    // With buildings in 3D a name of a part of town stands at roof height, and a house's number would lie across walls: none while the map is tilted.
    if (group === "placeLabels" && layer.type === "symbol") layout["symbol-height-offset"] = s.buildings3d ? ROOFS : undefined;
    const numbers = s.buildings3d && layer.type === "symbol" && NUMBERS.has(layer["source-layer"] ?? "");
    const filter = group === "states" ? statesWhenZoomedOut(layer.filter) : numbers ? ["all", ["<", ["pitch"], 20], ...(layer.filter ? [layer.filter] : [])] : layer.filter;
    ops.push({ id: layer.id, ...(filter !== layer.filter && { filter }), layout, paint });
  }
  return ops;
}

/**
 * Names CARTO's newer styles leave out, though their tiles have them: airports from zoom 10 (small ones from 12) and
 * mountain peaks from 11. Null on a basemap that names them itself, or has none. They go under the basemap's own names,
 * so a town's name comes first.
 */
export function placeNamesOfOurOwn(layers: readonly BaseLayer[], s: MapStyle, ctx: OpsContext, font: string[]): { before: string | undefined; layers: Record<string, unknown>[] } | null {
  const pois = layers.filter((l) => l["source-layer"] === "pois" && l.source);
  if (!s.poiLabels || !pois.length || pois.some((l) => filterValues(l.filter, "kind").includes("aerodrome"))) return null;
  const label = (id: string, kind: string, minzoom: number, extra: unknown[], smaller = 0) => ({
    id,
    type: "symbol",
    source: pois[0]!.source,
    "source-layer": "pois",
    minzoom,
    filter: ["all", ["==", ["get", "kind"], kind], ["has", "name"], ...extra],
    layout: {
      "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
      "text-font": font,
      "text-size": ["interpolate", ["linear"], ["zoom"], 10, (10.5 - smaller) * s.labelSize, 14, (12.5 - smaller) * s.labelSize],
      "text-max-width": 8,
      "text-padding": 6,
    },
    paint: { ...NAME_ON_LINE[ctx.satellite ? "photo" : ctx.dark ? "dark" : "light"] },
  });
  return {
    before: layers.find((l) => l.type === "symbol")?.id,
    layers: [
      label("own-airports", "aerodrome", 10, [["any", ["has", "iata"], [">=", ["zoom"], 12]]]),
      // A rock in Central Park is one too: smaller than any district.
      label("own-peaks", "peak", 11, [], 1.5),
    ],
  };
}

/** A main street's names: not the highways', which are named farther out already, nor the small streets'. */
function namesMainStreets(layer: BaseLayer): boolean {
  // What stands on a plate is a number.
  if (layer.type !== "symbol" || layerGroup(layer) !== "roadLabels" || layer.layout?.["icon-text-fit"]) return false;
  const kinds = [...filterValues(layer.filter, "kind_detail"), ...filterValues(layer.filter, "class")];
  return (kinds.includes("primary") || kinds.includes("secondary")) && !kinds.includes("residential") && !kinds.includes("minor");
}

/**
 * The names of main streets for the one zoom step before the basemap has them: people look for theirs under the storm.
 * Layers of their own, under all other names: the basemap's come before the names of districts, and this much farther
 * out they would push those off the map.
 */
export function earlyStreetNames(layers: readonly BaseLayer[], s: MapStyle, ctx: OpsContext): { before: string | undefined; layers: Record<string, unknown>[] } {
  const main = layers.filter((l) => l.minzoom && l.source && namesMainStreets(l));
  const looks = new Map(basemapOps(main, s, ctx).map((op) => [op.id, op]));
  const known = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
  return {
    before: layers.find((l) => l.type === "symbol")?.id,
    layers: main.flatMap((l) => {
      const look = looks.get(l.id);
      if (!look || look.layout.visibility === "none") return [];
      return [{ ...l, id: `early-${l.id}`, minzoom: l.minzoom! - 1, maxzoom: l.minzoom, layout: known({ ...l.layout, ...look.layout }), paint: known({ ...l.paint, ...look.paint }) }];
    }),
  };
}

/** The basemap draws its own county lines from this zoom on. */
export const COUNTY_ZOOM = 9;

/**
 * A change to the county lines' colour or width. On "Zoomed in", farther out than the basemap draws them, it couldn't
 * be seen: they go to "Always" with it. `zoom` is the map's now, null where there's no map to look at (Settings).
 */
export function changeCounties(before: CountyStyle, patch: Partial<Omit<CountyStyle, "show">>, zoom: number | null): CountyStyle {
  const show = before.show === "near" && zoom != null && zoom < COUNTY_ZOOM ? "always" : before.show;
  return { ...before, ...patch, show };
}

/**
 * Where our own layers go relative to the basemap: terrain shading above the
 * land and parks but under water, borders and roads (the first basemap line
 * layer); our county lines with the basemap's borders (just under its first
 * state or country line).
 */
export function insertionPoints(layers: readonly BaseLayer[]): { hillshade: string | undefined; counties: string | undefined; countyMinzoom: number } {
  const groups = layers.map((l) => [l, layerGroup(l)] as const);
  const firstLine = groups.find(([l, g]) => l.type === "line" || g === "water")?.[0].id;
  const border = groups.find(([, g]) => g === "states" || g === "countries")?.[0].id;
  const county = groups.find(([, g]) => g === "counties")?.[0];
  // On a plain map there's nothing to hand over to: ours stay at every zoom.
  return { hillshade: firstLine, counties: border, countyMinzoom: county?.minzoom ?? (isPlain(layers) ? 24 : COUNTY_ZOOM) };
}

/**
 * The basemap's names in the way of our own layers. Radar and warnings go above
 * everything the basemap draws and under its names, but CARTO's light styles
 * have a river name before their roads and buildings: below that name, white
 * roads would cover the radar and even a warning's line. `early` are the names
 * to move up before `next`, the first name after all ground (undefined: to the
 * top). Ours then go under the first of them.
 */
export function namesAboveGround(layers: readonly Pick<BaseLayer, "id" | "type">[]): { early: string[]; next: string | undefined } {
  const ground = layers.findLastIndex((l) => l.type !== "symbol");
  return { early: layers.slice(0, ground + 1).filter((l) => l.type === "symbol").map((l) => l.id), next: layers[ground + 1]?.id };
}

/** The basemap has no lines on it at all: plainStyle is standing in. */
export const isPlain = (layers: readonly BaseLayer[]) => !layers.some((l) => l.type === "line");

/**
 * Stands in for the basemap when its server can't be reached: plain land, so
 * the radar and warnings still show, over our own county lines (insertionPoints).
 * No `glyphs`: MapLibre draws the text itself then.
 */
export const plainStyle = (dark: boolean) => ({
  version: 8 as const,
  name: "Plain",
  sources: {},
  layers: [{ id: "background", type: "background" as const, paint: { "background-color": dark ? DARK_LAND : "#eceef1" } }],
});

/** The colour our zoomed-out county lines take: the person's, else the basemap's own county colour, else a neutral grey. */
export function countyLineColor(layers: readonly BaseLayer[], s: MapStyle, dark: boolean): string {
  if (s.counties.color) return s.counties.color;
  const own = layers.find((l) => layerGroup(l) === "counties")?.paint?.["line-color"];
  return typeof own === "string" ? own : dark ? "#3a4252" : "#a3acb9";
}

/** Our county lines' width: thin when zoomed out, as wide as the basemap's at the hand-off. */
export const countyLineWidth = (k: number) => ["interpolate", ["linear"], ["zoom"], 4, 0.3 * k, 9, 0.8 * k];

/** Nothing differs from the default (the controls hide their reset button). */
export function isDefaultStyle(s: MapStyle): boolean {
  return JSON.stringify(normalizeMapStyle(s)) === JSON.stringify(DEFAULT_MAP_STYLE);
}
