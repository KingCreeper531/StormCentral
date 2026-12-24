"use client";

import type { FeatureCollection } from "geojson";
import { useMemo } from "react";
import type { AutoArea } from "@/lib/auto-outlook/types";
import { useT } from "@/lib/i18n/use-t";
import { SLOTS } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";

const SRC = "auto-outlook";
/** A pale violet no official product has, and always as dots. */
export const AUTO_OUTLOOK_COLOR = "#cdbdff";

/**
 * The automatic storm outlook's areas. They lie under the radar and every official product, dotted where those have
 * solid or dashed edges, and the words "automatic, unofficial" stand on the edge itself.
 */
export function AutoOutlookLayer({ areas, selectedId, onSelect }: { areas: AutoArea[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  const label = t("Automatic, unofficial");
  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: areas.map((a) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [a.ring] }, properties: { id: a.id, label, selected: a.id === selectedId } })),
    }),
    [areas, label, selectedId],
  );
  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      { id: "auto-outlook-fill", type: "fill", source: SRC, paint: { "fill-color": AUTO_OUTLOOK_COLOR, "fill-opacity": ["case", ["get", "selected"], 0.16, 0.07] } },
      { id: "auto-outlook-edge", type: "line", source: SRC, layout: { "line-cap": "round" }, paint: { "line-color": "#000000", "line-width": 5, "line-opacity": 0.55, "line-dasharray": [0.01, 1.8] } },
      { id: "auto-outlook-line", type: "line", source: SRC, layout: { "line-cap": "round" }, paint: { "line-color": AUTO_OUTLOOK_COLOR, "line-width": 3, "line-dasharray": [0.01, 3] } },
      {
        id: "auto-outlook-label",
        type: "symbol",
        source: SRC,
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 320,
          "text-field": ["get", "label"],
          "text-font": font,
          "text-size": 11.5,
          "text-offset": [0, -0.9],
          "text-max-angle": 40,
          // Whatever else is there, an area never goes without it.
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: { "text-color": AUTO_OUTLOOK_COLOR, "text-halo-color": "#000000", "text-halo-width": 1.6 },
      },
    ],
    SLOTS.outlook,
  );
  useLayerClick(["auto-outlook-fill"], (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id !== "string") return false;
    onSelect(id);
  });
  return null;
}
