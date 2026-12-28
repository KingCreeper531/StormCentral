"use client";

import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification } from "maplibre-gl";
import { useMemo } from "react";
import type { AutoArea } from "@/lib/auto-outlook/types";
import { useT } from "@/lib/i18n/use-t";
import { SLOTS } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";

const SRC = "auto-outlook";
const POLYGONS: ExpressionSpecification = ["==", ["geometry-type"], "Polygon"];
/** A pale violet no official product has, and always as dots. */
export const AUTO_OUTLOOK_COLOR = "#cdbdff";

/**
 * The automatic storm outlook's areas. They lie under every warning, watch and discussion, dotted where those have
 * solid or dashed edges, and the words "automatic, unofficial" always stand at two of their tips. That has to be readable, so
 * it's over the radar; the inside is left clear, because a tint would change the radar's colours.
 */
export function AutoOutlookLayer({ areas, selectedId, onSelect }: { areas: AutoArea[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  const label = t("Automatic, unofficial");
  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: areas.flatMap((a) => [
        { type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [a.ring] }, properties: { id: a.id, words: label, selected: a.id === selectedId } },
        // The words stand at its northern and southern tips: an official product can lie over one of them.
        { type: "Feature" as const, geometry: { type: "Point" as const, coordinates: a.ring.reduce((n, p) => (p[1] > n[1] ? p : n)) }, properties: { id: a.id, label, side: "bottom" } },
        { type: "Feature" as const, geometry: { type: "Point" as const, coordinates: a.ring.reduce((n, p) => (p[1] < n[1] ? p : n)) }, properties: { id: a.id, label, side: "top" } },
      ]),
    }),
    [areas, label, selectedId],
  );
  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      { id: "auto-outlook-fill", type: "fill", source: SRC, paint: { "fill-color": AUTO_OUTLOOK_COLOR, "fill-opacity": 0.01 } },
      { id: "auto-outlook-edge", type: "line", source: SRC, filter: POLYGONS, layout: { "line-cap": "round" }, paint: { "line-color": "#000000", "line-width": ["case", ["get", "selected"], 7, 5], "line-opacity": 0.5 } },
      { id: "auto-outlook-line", type: "line", source: SRC, filter: POLYGONS, layout: { "line-cap": "round" }, paint: { "line-color": AUTO_OUTLOOK_COLOR, "line-width": ["case", ["get", "selected"], 4, 3], "line-dasharray": [0.01, 2.2] } },
      {
        id: "auto-outlook-label",
        type: "symbol",
        source: SRC,
        filter: ["has", "label"],
        layout: {
          "text-field": ["get", "label"],
          "text-font": font,
          "text-size": 12.5,
          "text-anchor": ["get", "side"],
          "text-radial-offset": 0.5,
          // Whatever else is there, an area never goes without it.
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: { "text-color": AUTO_OUTLOOK_COLOR, "text-halo-color": "#000000", "text-halo-width": 2 },
      },
      // Zoomed in, the tips are off the screen: then the words run along the edge.
      {
        id: "auto-outlook-edge-label",
        type: "symbol",
        source: SRC,
        filter: POLYGONS,
        minzoom: 7,
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 300,
          "text-field": ["get", "words"],
          "text-font": font,
          "text-size": 12.5,
          "text-max-angle": 70,
          "text-offset": [0, -1],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: { "text-color": AUTO_OUTLOOK_COLOR, "text-halo-color": "#000000", "text-halo-width": 2 },
      },
    ],
    SLOTS.tropical,
  );
  useLayerClick(["auto-outlook-fill"], (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id !== "string") return false;
    onSelect(id);
  });
  return null;
}
