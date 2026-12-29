/**
 * Every building as high as it is, on the tilted map ("3D buildings" in Map style, off by default). The heights are in
 * the tiles of the houses: ours carry `h` (its top) and `m` (where it begins) in meters (../own-map/trim), CARTO's
 * `height` and `min_height`, other basemaps `render_height` and `render_min_height`. Those without any get GUESSED_HEIGHT.
 * Pure; components/map/layers/buildings-3d-layer.tsx puts it on the map.
 */
import { SLOTS } from "./dress";
import type { FrameLevel } from "./frame-budget";
import type { BaseLayer } from "./style";
import { lightPosition, type MapSun } from "./sun";

export const BUILDINGS_3D_ID = "buildings-3d";
/** They grow out of the ground from here on, and stand at full height a little closer in. */
export const BUILDINGS_FROM = 14;
const GROWN = 14.7;
/** How much of its height a building has at a zoom, 0 to 1. */
export const grownAt = (zoom: number) => Math.min(1, Math.max(0, (zoom - BUILDINGS_FROM) / (GROWN - BUILDINGS_FROM)));
/** A house of one floor and its roof. */
export const GUESSED_HEIGHT = 5;
/** Farther out, a slow phone only gets the ones that stand out. */
export const TALL = 10;
/** And all of them again where only a few streets fit on the screen: most places have no tall ones. */
const ALL_FROM = 16;
/**
 * On 3D terrain MapLibre lays warnings and rain onto the ground, and a building drawn before them hides them: more than
 * half of a warning's color was gone. There the buildings come after everything of that kind, and while any of it is in
 * the picture they are so thin that color and border show through every one of them. On flat ground they are always
 * solid: warnings and rain are drawn over them, in the key's own colors.
 */
const THIN = 0.2;

type Json = unknown;
const num = (...names: string[]): Json[] => names.map((n) => ["get", n]);
/** Its top, meters over the ground. Anything else that draws one (light in its windows, shadows) asks these two. Never for words: ours has guesses among them, marked `g`. */
export const buildingTop: Json = ["to-number", ["coalesce", ...num("h", "height", "render_height"), GUESSED_HEIGHT], GUESSED_HEIGHT];
/** Where it begins: a tower on a base, a bridge between two houses. */
export const buildingFoot: Json = ["min", ["to-number", ["coalesce", ...num("m", "min_height", "render_min_height"), 0], 0], buildingTop];

/**
 * Walls and roofs from the ground to the roofs of towers. Plain grays without any blue: every color on the map means
 * weather, and a bluish gray is light rain. Under rain
 * a sixth of them shows: there they differ more, or nobody would see a city under a storm.
 */
const COLORS = {
  dark: { wall: ["#26282c", "#36383c", "#4c4f53"], roof: ["#3b3d41", "#54565b", "#7e8186"] },
  light: { wall: ["#d3d3d2", "#cacac9", "#bebebe"], roof: ["#f3f2f0", "#eeedeb", "#e7e6e5"] },
  photo: { wall: ["#a3a19c", "#aeaca7", "#b8b6b1"], roof: ["#c6c4be", "#d0cec9", "#dad8d3"] },
  rain: { wall: ["#3f4043", "#3f4043", "#3f4043"], roof: ["#b2b4b7", "#bfc1c4", "#cccdd0"] },
} as const;
/**
 * The thin ones on terrain: far from the ground's own tone, or nobody would see them. Bright glass on the dark map hides
 * less of the rain than dark glass: over it a level is read more than 5 dBZ wrong in 8 to 9 of 100 cases, with the solid
 * ones' grays at 0.25 it was 14 to 20, and with no building at all it is 3 (computed over 5 to 75 dBZ).
 */
const GLASS: Record<"dark" | "light" | "photo", Record<"wall" | "roof", readonly [string, string, string]>> = {
  dark: { wall: ["#b0b3b8", "#b0b3b8", "#b0b3b8"], roof: ["#ffffff", "#ffffff", "#ffffff"] },
  light: { wall: ["#55575b", "#55575b", "#55575b"], roof: ["#9a9da1", "#9a9da1", "#9a9da1"] },
  photo: { wall: ["#b0b3b8", "#b0b3b8", "#b0b3b8"], roof: ["#f0f1f2", "#f0f1f2", "#f0f1f2"] },
};
/** How much of the light has a side it comes from. */
const LIGHT = { dark: 0.45, light: 0.4, photo: 0.45, rain: 0.8 } as const;

export interface Buildings3dLook {
  dark: boolean;
  /** On the satellite map: a photo is neither dark nor light. */
  satellite: boolean;
  /** The ground is in 3D too. */
  terrain: boolean;
  /** On terrain: rain, a warning or a report is in the picture, or nobody knows yet. On flat ground: rain lies over the place. */
  weather: boolean;
  level: FrameLevel;
}
const lookOf = ({ dark, satellite }: Pick<Buildings3dLook, "dark" | "satellite">) => (satellite ? "photo" : dark ? "dark" : "light");
const colorsOf = (look: Omit<Buildings3dLook, "level">) => (look.weather && !look.terrain ? "rain" : lookOf(look));

/** One light for all that stands on the map, from the sun's side (./sun). */
export const buildings3dLight = (look: Omit<Buildings3dLook, "level">, sun: Pick<MapSun, "azimuth" | "altitude">) => ({ anchor: "map" as const, position: lightPosition(sun), intensity: LIGHT[colorsOf(look)], color: "#ffffff" });

/**
 * Whether they throw shadows (./city-shadows), for who wants them: only where the ground stays as it is all the same.
 * None with rain, a warning or a report in the picture (`any`), and none where drawing takes long. On the dark map nobody
 * would see them, a photo has its own from another hour, and on terrain the ground isn't flat.
 */
export const castsShadows = (look: Buildings3dLook, any: boolean): boolean => !look.dark && !look.satellite && !look.terrain && !look.weather && !any && look.level === "full";

/** What MapLibre lays onto 3D terrain: whatever stands there and was drawn before hides it. Points and words it doesn't. */
const LAID_DOWN = new Set(["fill", "line", "raster", "hillshade", "color-relief", "heatmap"]);

/**
 * The layer they go under, of all the map has, from the ground up. On flat ground they are the last of the basemap, under
 * everything that is laid over it. On terrain solid ones go under the first sign or name: what lies flat stays
 * together there, as the ground is painted anew for each break in it. Thin ones go right over the last area or line, be it a warning, a storm's
 * path or a line somebody measures, so that none is ever hidden; the signs over that stay as bright as they are.
 * `over`: they stand on what lies on the ground there, a past tornado's colors or a storm's shadow, or it would paint them over.
 */
export function buildings3dBefore(layers: readonly { id: string; type: string }[], terrain: boolean, thin: boolean, over = false): string | undefined {
  const others = layers.filter((l) => !l.id.startsWith(BUILDINGS_3D_ID));
  if (!terrain) return others.find((l) => l.id === (over ? SLOTS.buildings : SLOTS.base))?.id;
  const at = (slot: string) => others.findIndex((l) => l.id === slot);
  if (!thin) return others.slice(at(SLOTS.base)).find((l) => l.type === "symbol")?.id;
  return others[Math.max(others.findLastIndex((l) => LAID_DOWN.has(l.type)), at(SLOTS.warnings)) + 1]?.id;
}

/** Colors of a map's own for some of its buildings, where its tiles say which (a past tornado's: lib/past-tornadoes/houses). The others stay gray. */
export interface HouseColors {
  /** Which, and their color. */
  has: Json;
  color: Json;
  /** Nothing lies under them that they could hide. */
  opacity: number;
}

/** The name of a big street stays over the buildings. */
const BIG_STREET = /mot|trunk|pri|number|shield|highway|major/i;
/**
 * What lies on the street and would run across walls and roofs: thin lines and the names of smaller streets. Drawn before
 * the buildings, they are hidden where one stands in front. In rain they stay over it, as without buildings: there they are
 * what one finds the way by, and hardly anything of a wall is left for them to cross.
 */
export const liesOnStreet = (l: { id: string; type: string; sourceLayer?: string }): boolean =>
  l.type === "symbol" ? (l.sourceLayer === "roads" || l.sourceLayer === "transportation_name") && !BIG_STREET.test(l.id) : l.type === "line" && l.id.startsWith("street-");

export function buildings3dPaint(look: Omit<Buildings3dLook, "level"> & { own?: HouseColors | null }, level: FrameLevel = "full"): Record<string, Json> {
  const thin = look.terrain && look.weather;
  const { wall, roof } = thin ? GLASS[lookOf(look)] : COLORS[colorsOf(look)];
  const grow = (height: Json): Json => ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM, 0, GROWN, height];
  const byHeight = ([low, middle, high]: readonly [string, string, string]): Json => ["interpolate", ["linear"], buildingTop, GUESSED_HEIGHT, low, 60, middle, 250, high];
  const own = look.own;
  const colored = (gray: Json): Json => (own ? ["case", own.has, own.color, gray] : gray);
  return {
    "fill-extrusion-color": colored(byHeight(wall)),
    "fill-extrusion-roof-color": colored(byHeight(roof)),
    "fill-extrusion-height": grow(buildingTop),
    "fill-extrusion-base": grow(buildingFoot),
    "fill-extrusion-opacity": own ? own.opacity : thin ? THIN : 1,
    "fill-extrusion-vertical-gradient": true,
    // Darker at the foot: the first thing to go where drawing takes long, and never on a color that says something.
    "fill-extrusion-ambient-occlusion-wall-intensity": level === "full" && !own ? 0.45 : 0,
    "fill-extrusion-ambient-occlusion-wall-radius": 7,
  };
}

/** Which ones: not the outline of a building whose parts are drawn, on photos only what is higher than its picture shows, and on a slow phone fewer. `lit`: without the tall ones, which come with windows (./lit-windows). */
export function buildings3dFilter(level: FrameLevel, satellite = false, lit = false): Json {
  const whole: Json = ["all", ["!=", ["geometry-type"], "Point"], ["!=", ["get", "p"], 1], ["!=", ["get", "hide_3d"], true]];
  const tall: Json = [">=", buildingTop, TALL];
  if (lit) return ["all", whole, ["<", buildingTop, TALL]];
  if (satellite || level === "least") return ["all", whole, tall];
  return level === "full" ? whole : ["all", whole, ["any", [">=", ["zoom"], ALL_FROM], tall]];
}

/** The layer, on whichever source the basemap draws its own flat buildings from. Null: it has none. */
export function buildings3dLayer(base: readonly BaseLayer[], look: Buildings3dLook & { own?: HouseColors | null }): Record<string, Json> | null {
  const flat = base.find((l) => l.type === "fill" && (l["source-layer"] === "buildings" || l["source-layer"] === "building"));
  if (!flat?.source) return null;
  return {
    id: BUILDINGS_3D_ID,
    type: "fill-extrusion",
    source: flat.source,
    "source-layer": flat["source-layer"],
    minzoom: BUILDINGS_FROM,
    filter: buildings3dFilter(look.level, look.satellite),
    paint: buildings3dPaint(look, look.level),
  };
}
