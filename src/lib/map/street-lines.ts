/**
 * What people find themselves by, through the radar: thin light lines with a soft dark edge over it. From afar those are
 * the states, the big highways and the coast, so that one sees which of them a storm is about to reach; close in the
 * streets and houses under it. A light line on a dark edge shows on every radar color and hides next to none of it.
 * They are drawn from the basemap's own tiles, already loaded for its streets, so nothing more is downloaded.
 * Pure; the map side is components/map/layers/street-lines-layer.tsx.
 */
import type { BaseLayer } from "./style";

export type StreetKind = "highway" | "main" | "small" | "house" | "shore" | "state";

/** Two tile schemas: Protomaps (CARTO's now) and OpenMapTiles (MapTiler). */
type Schema = "protomaps" | "openmaptiles";

const isLine = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const isArea = ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]];
const has = (key: string, ...values: string[]) => ["in", ["get", key], ["literal", values]];
/** Driveways and the lanes of parking lots, only from as close in as the basemap has them. */
const notServiceYet = (key: string) => ["any", ["!=", ["get", key], "service"], [">=", ["zoom"], 15]];

/** Far out only the widest highways, and never their ramps: around a big city the others tangle. */
const farHighway = (wide: unknown[], ramp: unknown[]) => [["any", [">=", ["zoom"], 7], wide], ["any", [">=", ["zoom"], 9], ["!", ramp]]];

const FILTERS: Record<Schema, Record<StreetKind, unknown[]>> = {
  protomaps: {
    // Pools and fountains are water too.
    shore: ["all", isArea, ["!", has("kind", "swimming_pool", "fountain")]],
    state: ["all", isLine, ["in", ["get", "kind_detail"], ["literal", [2, 4]]]],
    highway: ["all", isLine, has("kind", "highway"), ...farHighway(has("kind_detail", "motorway"), ["==", ["get", "is_link"], true])],
    main: ["all", isLine, has("kind", "major_road")],
    small: ["all", isLine, ["any", has("kind", "minor_road"), has("kind_detail", "living_street")], notServiceYet("kind_detail")],
    // Not the parts tall buildings are made of: their lines would fill the house with a pattern.
    house: ["all", isArea, ["!=", ["get", "kind"], "building_part"]],
  },
  openmaptiles: {
    shore: ["all", isArea, ["!", has("class", "swimming_pool")]],
    state: ["all", isLine, ["in", ["get", "admin_level"], ["literal", [2, 4]]], ["!=", ["get", "maritime"], 1]],
    highway: ["all", isLine, has("class", "motorway")],
    main: ["all", isLine, has("class", "trunk", "primary", "secondary", "tertiary")],
    small: ["all", isLine, has("class", "minor", "service"), notServiceYet("class")],
    house: isArea,
  },
};

/** The layer of the tiles each is in. */
const TILE_LAYERS: Record<Schema, Record<StreetKind, string>> = {
  protomaps: { shore: "water", state: "boundaries", house: "buildings", small: "roads", main: "roads", highway: "roads" },
  openmaptiles: { shore: "water", state: "boundary", house: "building", small: "transportation", main: "transportation", highway: "transportation" },
};

interface Look {
  /** From this zoom on. */
  from: number;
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
  house: { from: 15.5, width: [[15.5, 0.6], [17, 1]], strength: [[15.5, 0.6], [16.2, 0.9]] },
  small: { from: 12.6, width: [[12.6, 0.4], [15, 1], [17, 2]], strength: [[12.6, 0.35], [14.2, 1]] },
  main: { from: 10.5, width: [[10.5, 0.5], [14, 1.4], [17, 3]], strength: [[10.5, 0.4], [13, 1]] },
  state: { from: 3, width: [[3, 0.5], [6, 0.9], [10, 1.4]], strength: [[3, 0.7], [6, 1], [11, 1], [13, 0.5]] },
  highway: { from: 5, width: [[5, 0.7], [7, 1], [9, 1.1], [14, 2], [17, 4]], strength: [[5, 0.85], [7, 1]] },
};
const ORDER = Object.keys(LOOKS) as StreetKind[];

/** The edge is this much wider than its line, so it shows a little on both sides. */
const EDGE_PX = 1.4;
const EDGE_BLUR_PX = 0.6;
/** How strong the two are. On the light map the line itself can't be seen beside the radar: its edge has to do more. */
const OPACITY = { dark: { edge: 0.42, line: 0.52 }, light: { edge: 0.46, line: 0.62 } } as const;

/** The shore has no edge, and is blue: it's water, not one more road. The darker one is for the light and streets maps. */
const SHORE = { dark: { color: "#8fb3cc", opacity: 0.6 }, light: { color: "#4d7285", opacity: 0.75 } } as const;
/** From afar the thousand small lakes of Minnesota would lie over the rain as rings: there the sea and the big lakes are drawn, the rest hardly, and a pond stays quieter than a coast. */
const BIG_WATER = has("kind", "ocean", "lake");

const curve = (stops: [number, number][], f: (n: number) => number) => ["interpolate", ["linear"], ["zoom"], ...stops.flatMap(([z, n]) => [z, Math.round(f(n) * 1000) / 1000])];

export interface StreetsOn {
  /** The person has the lines on. */
  on: boolean;
  /** A video: small streets and houses are too fine for it. */
  onAir: boolean;
  /** The satellite map shows the houses itself. */
  satellite: boolean;
  /** The browser asks to save data, on devices that are often slow ones too. */
  saveData: boolean;
}

/** Which lines to draw. */
export function streetKinds({ on, onAir, satellite, saveData }: StreetsOn): StreetKind[] {
  if (!on) return [];
  if (onAir) return ["shore", "main", "state", "highway"];
  return satellite || saveData ? ORDER.filter((k) => k !== "house") : ORDER;
}

export interface StreetLine {
  id: string;
  type: "line";
  source: string;
  "source-layer": string;
  minzoom: number;
  filter: unknown[];
  layout: Record<string, unknown>;
  paint: Record<string, unknown>;
}

/**
 * The layers for `kinds`, bottom to top: every edge, then every line, so that streets join at a crossing. None on a
 * basemap without streets (the plain one that stands in for it). `light`: the light or streets map is on screen.
 *
 * An edge and its line have everything but their paint in common: MapLibre then prepares their shapes only one time.
 */
export function streetLines(basemap: readonly BaseLayer[], kinds: readonly StreetKind[], light: boolean): StreetLine[] {
  const sourceOf = (name: string) => basemap.find((l) => l.source && l["source-layer"] === name)?.source;
  const schema: Schema | null = sourceOf("roads") ? "protomaps" : sourceOf("transportation") ? "openmaptiles" : null;
  if (!schema) return [];
  const ink = light ? "light" : "dark";
  const layer = (kind: StreetKind, part: string, paint: Record<string, unknown>): StreetLine => {
    const from = TILE_LAYERS[schema][kind];
    return {
      id: `street-${kind}-${part}`,
      type: "line",
      source: (sourceOf(from) ?? sourceOf(TILE_LAYERS[schema].highway))!,
      "source-layer": from,
      minzoom: LOOKS[kind].from,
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
    ...(["edge", "line"] as const).flatMap((part) =>
      drawn.filter((k) => k !== "shore").map((kind) => {
        const { width, strength } = LOOKS[kind];
        return layer(kind, part, {
          "line-color": part === "edge" ? "#000000" : "#ffffff",
          "line-opacity": curve(strength, (n) => n * OPACITY[ink][part]),
          "line-width": curve(width, (n) => n + (part === "edge" ? EDGE_PX : 0)),
          ...(part === "edge" && { "line-blur": EDGE_BLUR_PX }),
        });
      }),
    ),
  ];
}
