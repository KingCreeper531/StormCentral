import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { PolygonalGeometry } from "@/lib/geo";
import { measure } from "@/lib/hazard-packs";
import { SLOTS } from "@/lib/map/dress";
import { gravity } from "@/lib/world/order";
import type { WorldWarning } from "@/lib/world/types";

export const WORLD_SRC = "world-warnings";
/** Under every warning of the US's and Canada's, whichever came first: their colors and outlines stay as they are where one reaches over a border. */
export const WORLD_SLOT = SLOTS.abroad;
/** For a warning whose issuer gives no level: a gray that is nobody's level. */
export const NO_LEVEL = "#5b6b75";
/** The same on a dark map, where that one would be lost. */
const NO_LEVEL_DARK = "#b0bec5";

/** Whether what the shapes lie on is dark: the pictures from space, else a land color somebody picked, else the map's. */
export const onDark = ({ satellite, land, dark }: { satellite: boolean; land: string | null | undefined; dark: boolean }): boolean => satellite || (land ? brightness(land) < 0.2 : dark);
/** How bright a color is, 0 to 1. */
function brightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
/** Japan's emergency warning is nearly black, its danger warning and Germany's violet dark: on a dark map the gravest would be the ones nobody sees. */
const LOST_ON_DARK = 0.13;
const EDGE = "#1b1b1b";
const LIGHT_EDGE = "#ffffff";

/** A warning smaller than this on the screen is a dot of this size: farther out it would be gone. */
const DOT_PX = 6;
/** The zoom from which on something so many degrees of longitude wide is larger than the dot. */
const tooSmallUntil = (degrees: number) => Math.log2((DOT_PX * 360) / (512 * Math.max(1e-6, degrees)));

/** Under each other as in the country's own order. Between two countries nothing is weighed: the order they came in. */
export function worldFeatures(warnings: readonly WorldWarning[], shapes: ReadonlyMap<string, PolygonalGeometry>, now: number, dark = false): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: warnings.flatMap((w): Feature[] => {
      const geometry = shapes.get(w.id);
      if (!geometry || !w.area) return [];
      const color = w.level?.color ?? (dark ? NO_LEVEL_DARK : NO_LEVEL);
      const lost = dark && brightness(color) < LOST_ON_DARK;
      const properties = { id: w.id, color, edge: lost ? LIGHT_EDGE : EDGE, wash: lost ? LIGHT_EDGE : color, lost: lost ? 1 : 0, strong: lost || w.leads ? 1 : 0, by: w.area.by, later: w.begins && Date.parse(w.begins) > now ? 1 : 0, order: gravity(w) };
      const { box: [west, south, east, north] } = measure(geometry);
      const lat = (south + north) / 2;
      const until = tooSmallUntil(Math.max(east - west, (north - south) / Math.max(0.05, Math.cos((lat * Math.PI) / 180))));
      return [{ type: "Feature", geometry, properties }, ...(until > 0 ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [(west + east) / 2, lat] }, properties: { ...properties, until } }] : [])];
    }),
  };
}

const DRAWN: ExpressionSpecification = ["==", ["get", "by"], "drawn"];
const LOST: ExpressionSpecification = ["==", ["get", "lost"], 1];
/** The levels that lead a place's page: their wash outweighs any other's. */
const STRONG: ExpressionSpecification = ["==", ["get", "strong"], 1];
const LATER: ExpressionSpecification = ["==", ["get", "later"], 1];
/** A line of its color. One that leads is never let through: over a yellow that holds already, with the same outline, a red still to come looked orange, a level nobody gave. */
const PALER: ExpressionSpecification = ["case", ["all", LATER, ["!", STRONG]], 0.6, 1];
const ORDER = { "line-sort-key": ["get", "order"] as ExpressionSpecification, "line-join": "round", "line-cap": "round" } as const;

/**
 * A shape the issuer drew has a bold line in a dark casing, like a storm-based warning's; a region's outline is thin.
 * On a dark map a color too dark for it lies in a light casing, over a light wash. What hasn't begun is paler, of one that leads only the wash. Never dashed: that means "not official" all over the app.
 */
export const worldLayers = (): LayerSpecification[] => [
  { id: "world-fill", type: "fill", source: WORLD_SRC, layout: { "fill-sort-key": ["get", "order"] }, paint: { "fill-color": ["get", "wash"], "fill-opacity": ["case", LATER, ["case", STRONG, 0.14, 0.06], ["case", STRONG, 0.32, 0.13]] } },
  { id: "world-casing", type: "line", source: WORLD_SRC, filter: ["any", DRAWN, LOST], layout: ORDER, paint: { "line-color": ["get", "edge"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", LOST, 3, 2], 8, 5], "line-opacity": ["case", LATER, 0.35, 0.75] } },
  { id: "world-line", type: "line", source: WORLD_SRC, layout: ORDER, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", DRAWN, 1.1, 0.7], 8, ["case", DRAWN, 2.8, 1.2]], "line-opacity": PALER } },
  { id: "world-dot", type: "circle", source: WORLD_SRC, filter: ["all", ["has", "until"], ["<", ["zoom"], ["get", "until"]]], layout: { "circle-sort-key": ["get", "order"] }, paint: { "circle-radius": DOT_PX / 2, "circle-color": ["get", "color"], "circle-stroke-color": ["get", "edge"], "circle-stroke-width": 1, "circle-opacity": PALER } },
];
