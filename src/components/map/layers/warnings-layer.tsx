"use client";

import type { FeatureCollection } from "geojson";
import { useEffect, useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { casingFor } from "@/lib/map-mark-colors";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useLayerClick } from "./use-layer-click";
import { useGeoJsonLayers } from "./use-geojson-source";
import { WARNINGS_SRC, warningLayers } from "./warnings-style";

/**
 * How a polygon is drawn. Official products have solid lines, since dashed means "not official" all over the app:
 * storm-based warnings bold in a white casing (dark around orange and yellow, which white would wash out);
 * zone/county products (watches, advisories, other countries' warnings) as a light wash with a thin edge; SPC/WPC
 * discussions and watch boxes as outlines with nothing inside; the spotter network's unofficial warnings dashed and
 * labelled "SPOTTER" so they can't be mistaken for the NWS's.
 */
type Look = "storm" | "area" | "outline" | "spotter";
const lookOf = (a: WeatherAlert): Look =>
  a.source === "spotter" ? "spotter" : a.category === "discussion" || (a.source === "spc" && a.area === false) ? "outline" : a.area ? "area" : "storm";
const LAYER_ORDER: Record<Look, number> = { area: 0, outline: 0, spotter: 1, storm: 2 };
const SPOTTER_SHORT: Record<string, string> = {
  "Spotter Tornado Warning": "TOR",
  "Spotter Severe Thunderstorm Warning": "SVR",
  "Spotter Flash Flood Warning": "FFW",
  "Spotter Snow Squall Warning": "SQW",
  "Spotter Significant Weather Advisory": "SWA",
};

/** Hazard polygons styled with official hazard colours (NWS storm-based warnings plus everything on the hazard map). */
export function WarningsLayer({ alerts, selectedId, onSelect }: { alerts: WeatherAlert[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      // Areas under storm warnings, then low rank first, so the most dangerous polygons paint on top.
      features: alerts
        .filter((a) => a.geometry)
        .map((a) => ({ a, look: lookOf(a) }))
        .sort((x, y) => LAYER_ORDER[x.look] - LAYER_ORDER[y.look] || x.a.rank - y.a.rank)
        .map(({ a, look }) => ({
          type: "Feature",
          geometry: a.geometry!,
          properties: {
            id: a.id,
            color: a.color,
            casing: casingFor(a.color),
            look,
            emergency: a.tags.some((t) => t.includes("EMERGENCY") || t === "PDS") ? 1 : 0,
            label: look === "spotter" ? `SPOTTER ${SPOTTER_SHORT[a.event] ?? ""}`.trim() : "",
          },
        })),
    }),
    [alerts],
  );

  useGeoJsonLayers(WARNINGS_SRC, data, warningLayers, SLOTS.warnings);

  const { map } = useMapContext();
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const id of ["warn-selected-edge", "warn-selected"]) if (map.getLayer(id)) map.setFilter(id, ["==", ["get", "id"], selectedId ?? ""]);
  }, [map, selectedId]);

  useLayerClick(["warn-fill"], (e) => {
    // MapLibre lists the topmost feature first: a storm-based warning wins over the watch or advisory under it.
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === "string") onSelect(id);
  });
  return null;
}
