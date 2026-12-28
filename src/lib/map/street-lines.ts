/**
 * What people find themselves by, through the radar: thin light lines with a soft dark edge over it. From afar those are
 * the states, the big highways and the coast, so that one sees which of them a storm is about to reach; close in the
 * streets and houses under it. A light line on a dark edge shows on every radar color and hides next to none of it.
 * They are drawn from the basemap's own tiles, already loaded for its streets, so nothing more is downloaded.
 * Pure; the map side is components/map/layers/street-lines-layer.tsx.
 */
import { PHOTO_ENDS } from "../radar/satellite-map";
import type { BaseLayer } from "./style";

export type StreetKind = "highway" | "far" | "main" | "small" | "house" | "shore" | "state" | "county";

/** Two tile schemas: Protomaps (CARTO's now) and OpenMapTiles (MapTiler). */
type Schema = "protomaps" | "openmaptiles";

const isLine = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const isArea = ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]];
const has = (key: string, ...values: string[]) => ["in", ["get", key], ["literal", values]];
/** Driveways and the lanes of parking lots, only from as close in as the basemap has them. */
const notServiceYet = (key: string) => ["any", ["!=", ["get", key], "service"], [">=", ["zoom"], 15]];

/** Far out only the widest highways, and never their ramps: around a big city the others tangle. */
const farHighway = (wide: unknown[], ramp: unknown[]) => [["any", [">=", ["zoom"], 7], wide], ["any", [">=", ["zoom"], 12], ["!", ramp]]];

const FILTERS: Record<Schema, Record<StreetKind, unknown[]>> = {
  protomaps: {
    // Pools and fountains are water too.
    shore: ["all", isArea, ["!", has("kind", "swimming_pool", "fountain")]],
    state: ["all", isLine, ["in", ["get", "kind_detail"], ["literal", [2, 4]]]],
    county: ["all", isLine, ["==", ["get", "kind_detail"], 6]],
    highway: ["all", isLine, has("kind", "highway"), ...farHighway(has("kind_detail", "motorway"), ["==", ["get", "is_link"], true])],
    far: ["all", isLine, has("kind_detail", "trunk", "primary"), ["!=", ["get", "is_link"], true]],
    main: ["all", isLine, has("kind", "major_road")],
    small: ["all", isLine, ["any", has("kind", "minor_road"), has("kind_detail", "living_street")], notServiceYet("kind_detail")],
    // Not the parts tall buildings are made of: their lines would fill the house with a pattern.
    house: ["all", isArea, ["!=", ["get", "kind"], "building_part"]],
  },
  openmaptiles: {
    shore: ["all", isArea, ["!", has("class", "swimming_pool")]],
    state: ["all", isLine, ["in", ["get", "admin_level"], ["literal", [2, 4]]], ["!=", ["get", "maritime"], 1]],
    county: ["all", isLine, ["==", ["get", "admin_level"], 6], ["!=", ["get", "maritime"], 1]],
    highway: ["all", isLine, has("class", "motorway")],
    far: ["all", isLine, has("class", "trunk", "primary"), ["!=", ["get", "ramp"], 1]],
    main: ["all", isLine, has("class", "trunk", "primary", "secondary", "tertiary")],
    small: ["all", isLine, has("class", "minor", "service"), notServiceYet("class")],
    house: isArea,
  },
};

/** The layer of the tiles each is in. */
const TILE_LAYERS: Record<Schema, Record<StreetKind, string>> = {
  protomaps: { shore: "water", county: "boundaries", state: "boundaries", house: "buildings", small: "roads", main: "roads", far: "roads", highway: "roads" },
  openmaptiles: { shore: "water", county: "boundary", state: "boundary", house: "building", small: "transportation", main: "transportation", far: "transportation", highway: "transportation" },
};

interface Look {
  /** From this zoom on, and to that one. */
  from: number;
  to?: number;
  /** Zoom and width in pixels. */
  width: [number, number][];
  /** Zoom and strength, 0 to 1. */
  strength: [number, number][];
}

/**
 * Bottom to top: a highway goes over a small street, and every street over a house and a shore. Houses wait until 15.5: in the
 * middle of a big city their outlines take the longest to draw, longer the farther out, and before zoom 15 the
 * basemap's tiles only have the large buildings.
 */
const LOOKS: Record<StreetKind, Look> = {
  shore: { from: 3, width: [[3, 0.6], [7, 0.8], [12, 1.2], [16, 1.6]], strength: [[3, 0.75], [9, 1], [14, 1]] },
  county: { from: 8, width: [[8, 0.6], [12, 0.8]], strength: [[8, 0.6], [8.4, 1], [12, 1], [14, 0.5]] },
  house: { from: 15.5, width: [[15.5, 0.6], [17, 1]], strength: [[15.5, 0.6], [16.2, 0.9]] },
  small: { from: 12.6, width: [[12.6, 0.3], [14, 0.6], [15, 1], [17, 2]], strength: [[12.6, 0.35], [14.2, 1]] },
  main: { from: 10.5, width: [[10.5, 0.5], [13, 1], [14, 1.4], [17, 3]], strength: [[10.5, 0.4], [13, 1]] },
  /** Only where there is no freeway in view (components/map/layers/far-roads): the one road of Maui, of Alaska's middle, of Montana's plains. Then the streets come. */
  far: { from: 8, to: 11.5, width: [[8, 0.8], [11, 1]], strength: [] },
  state: { from: 3, width: [[3, 0.5], [6, 0.9], [10, 1.4]], strength: [[3, 0.7], [6, 1], [11, 1], [13, 0.5]] },
  highway: { from: 5, width: [[5, 0.7], [7, 1], [9, 1.2], [11, 1.8], [13, 2.4], [14, 2.6], [17, 4.2]], strength: [[5, 0.55], [9, 0.65], [11, 1]] },
};
const ORDER = Object.keys(LOOKS) as StreetKind[];

/** The edge is this much wider than its line, so it shows a little on both sides. */
const EDGE_PX = 1.4;
const EDGE_BLUR_PX = 0.6;
/** What the map looks like under them; "photo" is the satellite map. */
export type Ink = "dark" | "light" | "streets" | "photo";
export const inkOf = (dark: boolean, basemap: string, satellite = false): Ink => (satellite ? "photo" : dark ? "dark" : basemap === "streets" ? "streets" : "light");

interface Paint {
  /** How strong the line is. It's white everywhere: yellow, a freeway was taken for a wind warning's outline. */
  line: number;
  /** The edge's, black where none is said. */
  edgeColor?: string;
  edge: number;
}
type Edged = Exclude<StreetKind, "shore" | "county" | "far">;
/**
 * How strong each is: a freeway can be told from a side street under the rain and beside it. On the light maps a line can't
 * be seen beside the radar, so its edge has to do more, but a small street's stays faint: hundreds of them made the map
 * gray. The streets map has a brown edge, which doesn't turn its yellow roads gray.
 */
const DARK: Record<Edged, Paint> = { highway: { line: 0.8, edge: 0.46 }, main: { line: 0.5, edge: 0.42 }, small: { line: 0.3, edge: 0.34 }, house: { line: 0.3, edge: 0.3 }, state: { line: 0.52, edge: 0.42 } };
export const PAINTS: Record<Ink, Record<Edged, Paint>> = {
  dark: DARK,
  photo: DARK,
  light: { highway: { line: 0.9, edge: 0.52 }, main: { line: 0.75, edge: 0.44 }, small: { line: 0.65, edge: 0.25 }, house: { line: 0.5, edge: 0.25 }, state: { line: 0.62, edge: 0.46 } },
  streets: {
    highway: { line: 0.75, edgeColor: "#3d2a00", edge: 0.52 }, main: { line: 0.62, edgeColor: "#3d2a00", edge: 0.42 },
    small: { line: 0.7, edgeColor: "#2e2200", edge: 0.25 }, house: { line: 0.5, edge: 0.25 }, state: { line: 0.62, edge: 0.46 },
  },
};

/** The shore has no edge, and is blue: it's water, not one more road. The darker one is for the light and streets maps. */
const SHORE = { dark: { color: "#8fb3cc", opacity: 0.6 }, light: { color: "#4d7285", opacity: 0.75 } } as const;
/** From afar the thousand small lakes of Minnesota would lie over the rain as rings: there the sea and the big lakes are drawn, the rest hardly, and a pond stays quieter than a coast. */
const BIG_WATER = has("kind", "ocean", "lake");

/** Warnings are given by county. A thin line, weaker than all others, so that nobody takes it for a state's or a road. It
 * stands in for the basemap's own (./style: countiesOver), in the color and width somebody chose for that. */
const COUNTY = { dark: { color: "#ffffff", opacity: 0.4 }, light: { color: "#1f2937", opacity: 0.4 } } as const;
const COUNTY_EDGE = 0.32;
/** A color somebody picked has to be told apart. */
const COUNTY_PICKED = 0.75;
/** Our own lines from afar (./style: "always") end where these begin. */
export const COUNTY_OVER_ZOOM = LOOKS.county.from;

const curve = (stops: [number, number][], f: (n: number) => number) => ["interpolate", ["linear"], ["zoom"], ...stops.flatMap(([z, n]) => [z, Math.round(f(n) * 1000) / 1000])];

export interface StreetsOn {
  /** The person has the lines on. */
  on: boolean;
  /** A video: small streets and houses are too fine for it. */
  onAir: boolean;
  /** The browser asks to save data, on devices that are often slow ones too. */
  saveData: boolean;
  /** The person has the map's own county lines on. */
  counties?: boolean;
}

/** Which lines to draw. */
export function streetKinds({ on, onAir, saveData, counties = true }: StreetsOn): StreetKind[] {
  if (!on) return [];
  const left = new Set<StreetKind>([...(onAir ? (["small", "house", "far"] as const) : []), ...(saveData ? (["house"] as const) : []), ...(counties ? [] : (["county"] as const))]);
  return left.size ? ORDER.filter((k) => !left.has(k)) : ORDER;
}

export interface StreetLine {
  id: string;
  type: "line";
  source: string;
  "source-layer": string;
  minzoom: number;
  maxzoom?: number;
  filter: unknown[];
  layout: Record<string, unknown>;
  paint: Record<string, unknown>;
}

/**
 * The layers for `kinds`, bottom to top: every edge, then every line, so that streets join at a crossing. None on a
 * basemap without streets (the plain one that stands in for it).
 *
 * An edge and its line have everything but their paint in common: MapLibre then prepares their shapes only one time.
 */
export function streetLines(basemap: readonly BaseLayer[], kinds: readonly StreetKind[], look: Ink, counties: { color: string | null; width: number } = { color: null, width: 1 }): StreetLine[] {
  const sourceOf = (name: string) => basemap.find((l) => l.source && l["source-layer"] === name)?.source;
  const schema: Schema | null = sourceOf("roads") ? "protomaps" : sourceOf("transportation") ? "openmaptiles" : null;
  if (!schema) return [];
  const ink = look === "light" || look === "streets" ? "light" : "dark";
  const layer = (kind: StreetKind, part: string, paint: Record<string, unknown>): StreetLine => {
    const from = TILE_LAYERS[schema][kind];
    return {
      id: `street-${kind}-${part}`,
      type: "line",
      source: (sourceOf(from) ?? sourceOf(TILE_LAYERS[schema].highway))!,
      "source-layer": from,
      // The satellite map shows the houses itself, up to its last sharp zoom.
      minzoom: kind === "house" && look === "photo" ? PHOTO_ENDS[0] : LOOKS[kind].from,
      ...(LOOKS[kind].to && { maxzoom: LOOKS[kind].to }),
      filter: FILTERS[schema][kind],
      layout: { "line-join": "round", "line-cap": "round" },
      paint,
    };
  };
  const drawn = ORDER.filter((k) => kinds.includes(k));
  const shore = drawn.filter((k) => k === "shore").map((kind) => {
    const { width, strength } = LOOKS[kind];
    const at = strength.flatMap(([z, n]) => {
      const full = Math.round(n * SHORE[ink].opacity * 1000) / 1000;
      return [z, schema === "protomaps" ? ["case", BIG_WATER, full, Math.round(full * (z < 9 ? 200 : 600)) / 1000] : full];
    });
    return layer(kind, "line", { "line-color": SHORE[ink].color, "line-opacity": ["interpolate", ["linear"], ["zoom"], ...at], "line-width": curve(width, (n) => n) });
  });
  return [
    ...shore,
    // On black land nobody sees it, and over yellow and orange rain a white line alone is gone.
    ...(ink === "dark" ? drawn.filter((k) => k === "county").map((kind) => layer(kind, "edge", { "line-color": "#000000", "line-opacity": curve(LOOKS.county.strength, (n) => n * COUNTY_EDGE), "line-width": curve(LOOKS.county.width, (n) => n * counties.width + EDGE_PX), "line-blur": EDGE_BLUR_PX })) : []),
    ...drawn.filter((k) => k === "county").map((kind) => layer(kind, "line", { "line-color": counties.color ?? COUNTY[ink].color, "line-opacity": curve(LOOKS.county.strength, (n) => n * (counties.color ? COUNTY_PICKED : COUNTY[ink].opacity)), "line-width": curve(LOOKS.county.width, (n) => n * counties.width) })),
    ...(["edge", "line"] as const).flatMap((part) =>
      drawn.filter((k): k is Edged | "far" => k !== "shore" && k !== "county").map((kind) => {
        const { width, strength } = LOOKS[kind];
        const paint = PAINTS[look][kind === "far" ? "main" : kind];
        return layer(kind, part, {
          "line-color": part === "edge" ? (paint.edgeColor ?? "#000000") : "#ffffff",
          // Strength 0 costs nothing to draw, and can change without preparing a tile anew.
          "line-opacity": kind === "far" ? 0 : curve(strength, (n) => n * paint[part]),
          "line-width": curve(width, (n) => n + (part === "edge" ? EDGE_PX : 0)),
          ...(part === "edge" && { "line-blur": EDGE_BLUR_PX }),
        });
      }),
    ),
  ];
}
