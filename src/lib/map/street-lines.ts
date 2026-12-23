/**
 * Streets and houses through the radar: close in, thin light lines with a soft dark edge over it, so that people see
 * which streets are under the storm. A light line on a dark edge shows on every radar color and hides next to none of
 * it. They are drawn from the basemap's own tiles, already loaded for its streets, so nothing more is downloaded.
 * Pure; the map side is components/map/layers/street-lines-layer.tsx.
 */
import type { BaseLayer } from "./style";

export type StreetKind = "highway" | "main" | "small" | "house";

/** Two tile schemas: Protomaps (CARTO's now) and OpenMapTiles (MapTiler). */
type Schema = "protomaps" | "openmaptiles";

const isLine = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const isArea = ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]];
const has = (key: string, ...values: string[]) => ["in", ["get", key], ["literal", values]];
/** Driveways and the lanes of parking lots, only from as close in as the basemap has them. */
const notServiceYet = (key: string) => ["any", ["!=", ["get", key], "service"], [">=", ["zoom"], 15]];

const FILTERS: Record<Schema, Record<StreetKind, unknown[]>> = {
  protomaps: {
    highway: ["all", isLine, has("kind", "highway")],
    main: ["all", isLine, has("kind", "major_road")],
    small: ["all", isLine, ["any", has("kind", "minor_road"), has("kind_detail", "living_street")], notServiceYet("kind_detail")],
    // Not the parts tall buildings are made of: their lines would fill the house with a pattern.
    house: ["all", isArea, ["!=", ["get", "kind"], "building_part"]],
  },
  openmaptiles: {
    highway: ["all", isLine, has("class", "motorway")],
    main: ["all", isLine, has("class", "trunk", "primary", "secondary", "tertiary")],
    small: ["all", isLine, has("class", "minor", "service"), notServiceYet("class")],
    house: isArea,
  },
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
 * Bottom to top: a highway goes over a small street, and every street over a house. Houses wait until 15.5: in the
 * middle of a big city their outlines take the longest to draw, longer the farther out, and before zoom 15 the
 * basemap's tiles only have the large buildings.
 */
const LOOKS: Record<StreetKind, Look> = {
  house: { from: 15.5, width: [[15.5, 0.6], [17, 1]], strength: [[15.5, 0.6], [16.2, 0.9]] },
  small: { from: 12.6, width: [[12.6, 0.4], [15, 1], [17, 2]], strength: [[12.6, 0.35], [14.2, 1]] },
  main: { from: 10.5, width: [[10.5, 0.5], [14, 1.4], [17, 3]], strength: [[10.5, 0.4], [13, 1]] },
  highway: { from: 9, width: [[9, 0.7], [14, 2], [17, 4]], strength: [[9, 0.5], [12, 1]] },
};
const ORDER = Object.keys(LOOKS) as StreetKind[];

/** The edge is this much wider than its line, so it shows a little on both sides. */
const EDGE_PX = 1.4;
const EDGE_BLUR_PX = 0.6;
/** How strong the two are. On the light map the line itself can't be seen beside the radar: its edge has to do more. */
const OPACITY = { dark: { edge: 0.42, line: 0.52 }, light: { edge: 0.46, line: 0.62 } } as const;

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
  if (onAir) return ["main", "highway"];
  return satellite || saveData ? ["small", "main", "highway"] : ORDER;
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
  const sourceOf = (...names: string[]) => basemap.find((l) => l.source && names.includes(l["source-layer"] ?? ""));
  const roads = sourceOf("roads", "transportation");
  if (!roads) return [];
  const schema: Schema = roads["source-layer"] === "roads" ? "protomaps" : "openmaptiles";
  const [roadLayer, houseLayer] = schema === "protomaps" ? ["roads", "buildings"] : ["transportation", "building"];
  const houses = sourceOf(houseLayer)?.source ?? roads.source!;
  const opacity = OPACITY[light ? "light" : "dark"];
  return (["edge", "line"] as const).flatMap((part) =>
    ORDER.filter((k) => kinds.includes(k)).map((kind): StreetLine => {
      const { from, width, strength } = LOOKS[kind];
      return {
        id: `street-${kind}-${part}`,
        type: "line",
        source: kind === "house" ? houses : roads.source!,
        "source-layer": kind === "house" ? houseLayer : roadLayer,
        minzoom: from,
        filter: FILTERS[schema][kind],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": part === "edge" ? "#000000" : "#ffffff",
          "line-opacity": curve(strength, (n) => n * opacity[part]),
          "line-width": curve(width, (n) => n + (part === "edge" ? EDGE_PX : 0)),
          ...(part === "edge" && { "line-blur": EDGE_BLUR_PX }),
        },
      };
    }),
  );
}
