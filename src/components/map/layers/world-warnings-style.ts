import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { PolygonalGeometry } from "@/lib/geo";
import type { WorldWarning } from "@/lib/world/types";

export const WORLD_SRC = "world-warnings";
/** For a warning whose issuer gives no level: a gray that is nobody's level. */
export const NO_LEVEL = "#5b6b75";
/** The same on a dark map, where that one would be lost. */
const NO_LEVEL_DARK = "#b0bec5";

/** Under each other as in the country's own order. Between two countries nothing is weighed: the order they came in. */
export function worldFeatures(warnings: readonly WorldWarning[], shapes: ReadonlyMap<string, PolygonalGeometry>, now: number, dark = false): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: warnings.flatMap((w): Feature[] => {
      const geometry = shapes.get(w.id);
      if (!geometry || !w.area) return [];
      return [{ type: "Feature", geometry, properties: { id: w.id, color: w.level?.color ?? (dark ? NO_LEVEL_DARK : NO_LEVEL), by: w.area.by, later: w.begins && Date.parse(w.begins) > now ? 1 : 0, order: w.level?.step ?? 0 } }];
    }),
  };
}

const DRAWN: ExpressionSpecification = ["==", ["get", "by"], "drawn"];
const LATER: ExpressionSpecification = ["==", ["get", "later"], 1];
const ORDER = { "line-sort-key": ["get", "order"] as ExpressionSpecification, "line-join": "round", "line-cap": "round" } as const;

/**
 * A shape the issuer drew has a bold line in a dark casing, like a storm-based warning's; a region's outline is thin.
 * What hasn't begun is paler. Never dashed: that means "not official" all over the app.
 */
export const worldLayers = (): LayerSpecification[] => [
  { id: "world-fill", type: "fill", source: WORLD_SRC, layout: { "fill-sort-key": ["get", "order"] }, paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", LATER, 0.06, 0.13] } },
  { id: "world-casing", type: "line", source: WORLD_SRC, filter: DRAWN, layout: ORDER, paint: { "line-color": "#1b1b1b", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2, 8, 5], "line-opacity": ["case", LATER, 0.35, 0.75] } },
  { id: "world-line", type: "line", source: WORLD_SRC, layout: ORDER, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", DRAWN, 1.1, 0.7], 8, ["case", DRAWN, 2.8, 1.2]], "line-opacity": ["case", LATER, 0.6, 1] } },
];
