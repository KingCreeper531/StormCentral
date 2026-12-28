/**
 * Every building as high as it is, on the tilted map ("3D buildings" in Map style, off by default). The heights are in
 * the tiles of the houses: ours carry `h` (its top) and `m` (where it begins) in meters (../own-map/trim), CARTO's
 * `height` and `min_height`, other basemaps `render_height` and `render_min_height`. Those without any get GUESSED_HEIGHT.
 * Pure; components/map/layers/buildings-3d-layer.tsx puts it on the map.
 */
import { SLOTS } from "./dress";
import type { FrameLevel } from "./frame-budget";
import type { BaseLayer } from "./style";

export const BUILDINGS_3D_ID = "buildings-3d";
/** They grow out of the ground from here on, and stand at full height a little closer in. */
export const BUILDINGS_FROM = 14;
const GROWN = 14.7;
/** A house of one floor and its roof. */
export const GUESSED_HEIGHT = 5;
/** Farther out, a slow phone only gets the ones that stand out. */
const TALL = 10;
/** And all of them again where only a few streets fit on the screen: most places have no tall ones. */
const ALL_FROM = 16;
/** The radar under them has to be seen: they're a view of a place, never what hides a storm. */
const OPACITY = 0.6;
/**
 * On 3D terrain MapLibre lays warnings onto the ground, and a building drawn before them hides them: more than half of a
 * warning's color was gone. There the buildings come after everything of that kind and are thinner, so that color
 * and border show through every one of them.
 */
const OPACITY_ON_TERRAIN = 0.25;

type Json = unknown;
const num = (...names: string[]): Json[] => names.map((n) => ["get", n]);
/** Its top, meters over the ground. Anything else that draws one (light in its windows, shadows) asks these two. Never for words: ours has guesses among them, marked `g`. */
export const buildingTop: Json = ["to-number", ["coalesce", ...num("h", "height", "render_height"), GUESSED_HEIGHT], GUESSED_HEIGHT];
/** Where it begins: a tower on a base, a bridge between two houses. */
export const buildingFoot: Json = ["min", ["to-number", ["coalesce", ...num("m", "min_height", "render_min_height"), 0], 0], buildingTop];

/** From the ground to the roofs of towers. Grays, because every color on the map means weather. */
const COLORS = { dark: ["#2a313d", "#4a5466"], light: ["#d3d7dd", "#a9b0bc"], photo: ["#c9ccd1", "#eceef1"] } as const;

export interface Buildings3dLook {
  dark: boolean;
  /** On the satellite map: a photo is neither dark nor light. */
  satellite: boolean;
  /** The ground is in 3D too. */
  terrain: boolean;
  level: FrameLevel;
}

/** What MapLibre lays onto 3D terrain: whatever stands there and was drawn before hides it. Points and words it doesn't. */
const LAID_DOWN = new Set(["fill", "line", "raster", "hillshade", "color-relief", "heatmap"]);

/**
 * The layer they go under, of all the map has, from the ground up. On terrain it's right over the last area or line,
 * be it a warning, a storm's path or a line somebody measures, so that none is ever hidden; the signs over that stay as
 * bright as they are.
 */
export function buildings3dBefore(layers: readonly { id: string; type: string }[], terrain: boolean): string | undefined {
  const others = layers.filter((l) => l.id !== BUILDINGS_3D_ID);
  if (!terrain) return others.find((l) => l.id === SLOTS.buildings)?.id;
  const last = Math.max(others.findLastIndex((l) => LAID_DOWN.has(l.type)), others.findIndex((l) => l.id === SLOTS.warnings));
  return others[last + 1]?.id;
}

/** Colors of a map's own for some of its buildings, where its tiles say which (a past tornado's: lib/past-tornadoes/houses). The others stay gray. */
export interface HouseColors {
  /** Which, and their color. */
  has: Json;
  color: Json;
  /** Nothing lies under them that they could hide. */
  opacity: number;
}

export function buildings3dPaint({ dark, satellite, terrain, own }: Omit<Buildings3dLook, "level"> & { own?: HouseColors | null }): Record<string, Json> {
  const [low, high] = COLORS[satellite ? "photo" : dark ? "dark" : "light"];
  const gray: Json = ["interpolate", ["linear"], buildingTop, GUESSED_HEIGHT, low, 120, high];
  const grow = (height: Json): Json => ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM, 0, GROWN, height];
  return {
    "fill-extrusion-color": own ? ["case", own.has, own.color, gray] : gray,
    "fill-extrusion-height": grow(buildingTop),
    "fill-extrusion-base": grow(buildingFoot),
    "fill-extrusion-opacity": own ? own.opacity : terrain ? OPACITY_ON_TERRAIN : OPACITY,
    "fill-extrusion-vertical-gradient": true,
  };
}

/** Which ones: not the outline of a building whose parts are drawn, and on a slow phone fewer. */
export function buildings3dFilter(level: FrameLevel): Json {
  const whole: Json = ["all", ["!=", ["geometry-type"], "Point"], ["!=", ["get", "p"], 1], ["!=", ["get", "hide_3d"], true]];
  if (level === "full") return whole;
  const tall: Json = [">=", buildingTop, TALL];
  return ["all", whole, level === "less" ? ["any", [">=", ["zoom"], ALL_FROM], tall] : tall];
}
/** On the slowest they wait for the closer look, where few fit on the screen. */
export const buildings3dFrom = (level: FrameLevel) => (level === "least" ? 15.5 : BUILDINGS_FROM);

/** The layer, on whichever source the basemap draws its own flat buildings from. Null: it has none. */
export function buildings3dLayer(base: readonly BaseLayer[], look: Buildings3dLook & { own?: HouseColors | null }): Record<string, Json> | null {
  const flat = base.find((l) => l.type === "fill" && (l["source-layer"] === "buildings" || l["source-layer"] === "building"));
  if (!flat?.source) return null;
  return {
    id: BUILDINGS_3D_ID,
    type: "fill-extrusion",
    source: flat.source,
    "source-layer": flat["source-layer"],
    minzoom: buildings3dFrom(look.level),
    filter: buildings3dFilter(look.level),
    paint: buildings3dPaint(look),
  };
}
