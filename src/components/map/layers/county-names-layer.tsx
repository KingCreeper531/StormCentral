"use client";

import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection, Point } from "geojson";
import type { ExpressionSpecification, LayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useAlertText } from "@/hooks/later-queries";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { COUNTIES_FROM, COUNTIES_TO, COUNTY_NAMES_URL, countyFeatures, type CountyFile, warnedCounties } from "@/lib/map/county-names";
import { COUNTY_ZOOM } from "@/lib/map/style";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

const SRC = "county-names";
const NONE: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };
const LIT_LAYER = "county-names-lit";
const LIT: ExpressionSpecification = ["==", ["get", "lit"], 1];
const looks = (font: string[]) =>
  ({
    "text-field": ["get", "label"],
    "text-font": font,
    "text-transform": "uppercase",
    "text-letter-spacing": 0.16,
    "text-size": ["interpolate", ["linear"], ["zoom"], 7.5, 10, 10, 12],
    "text-max-width": 9,
    "text-padding": 6,
  }) satisfies SymbolLayerSpecification["layout"];
/** Shown and gone by degrees. */
const seen = (from: number, opacity: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], from, 0, from + 0.3, opacity, 10.8, opacity, COUNTIES_TO, 0];

/** Spaced capitals, as maps write areas: no dot, and no town looks like that. */
export const countyLayers = (font: string[]): LayerSpecification[] => [
  {
    id: SRC,
    type: "symbol",
    source: SRC,
    minzoom: COUNTIES_FROM,
    maxzoom: COUNTIES_TO,
    filter: ["all", ["!", LIT], [">=", ["zoom"], ["get", "from"]]],
    layout: { ...looks(font), "symbol-sort-key": ["-", 10_000, ["get", "wide"]] },
    paint: { "text-halo-width": 1.3, "text-opacity": seen(COUNTIES_FROM, 0.75) },
  },
];
/** Those of the open warning: over its color, which would tint them. */
export const litLayers = (font: string[]): LayerSpecification[] => [
  { id: LIT_LAYER, type: "symbol", source: LIT_LAYER, minzoom: COUNTIES_FROM, maxzoom: COUNTIES_TO, layout: { ...looks(font), "symbol-sort-key": ["-", 10_000, ["get", "wide"]] }, paint: { "text-halo-width": 1.6, "text-opacity": seen(COUNTIES_FROM, 1) } },
];

/** Over the warnings' color, but under their one label and the map's own names: which stands higher gets the room first, and neither must lose it to a county. */
export function overWarnings(order: readonly string[]): string {
  return order.find((id) => id === "warn-spotter-casing") ?? order[order.indexOf(SLOTS.warnings) + 1] ?? SLOTS.tracks;
}

/** Whether the map has been near enough for their names. */
function useNearEnough(): boolean {
  const { map } = useMapContext();
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!mapAlive(map) || near) return;
    const look = () => mapAlive(map) && map.getZoom() >= COUNTIES_FROM - 0.4 && setNear(true);
    look();
    map.on("zoom", look);
    return () => void map.off("zoom", look);
  }, [map, near]);
  return near;
}

/** The names of US counties, quiet, under the towns, the radar's signs and every warning; those of the open warning's counties stand out. */
export function CountyNamesLayer({ alert }: { alert: WeatherAlert | null }) {
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  // As the county lines: off, zoomed in, or always. A warning's own counties are named from further out.
  const lines = useMapStyleStore((s) => s.style.counties.show);
  const shown = useMapStyleStore((s) => s.style.placeLabels) && lines !== "off";
  const near = useNearEnough();
  const { data: names = NONE } = useQuery({
    queryKey: ["county-names"] as const,
    queryFn: async ({ signal }) => countyFeatures(await getJson<CountyFile>(COUNTY_NAMES_URL, { signal })),
    enabled: near && shown,
    staleTime: Infinity,
  });
  const open = alert && (alert.source ?? "nws") === "nws" ? alert : null;
  const late = useAlertText(open && !open.areaDesc ? open : null).data;
  const lit = useMemo(() => (open ? warnedCounties({ areaDesc: open.areaDesc || late?.alert?.areaDesc || "" }, open.description || late?.text || "", names).join() : ""), [open, late, names]);
  const [quiet, bright] = useMemo(() => {
    if (!shown) return [NONE, NONE];
    const ids = new Set(lit.split(",").map(Number));
    const own = lit ? names.features.filter((f) => ids.has(f.properties!.id)) : [];
    return [own.length ? { ...names, features: names.features.map((f) => (ids.has(f.properties!.id) ? { ...f, properties: { ...f.properties, lit: 1 } } : f)) } : names, { ...NONE, features: own }];
  }, [names, lit, shown]);
  useGeoJsonLayers(SRC, quiet, countyLayers, SLOTS.tropical);
  useGeoJsonLayers(LIT_LAYER, bright, litLayers, useMemo(() => overWarnings(mapAlive(map) ? map.getLayersOrder() : []), [map]));
  const from = lines === "near" ? COUNTY_ZOOM : COUNTIES_FROM;
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(SRC)) return;
    map.setLayerZoomRange(SRC, from, COUNTIES_TO);
    map.setPaintProperty(SRC, "text-opacity", seen(from, 0.75));
  }, [map, from]);
  const { text, halo } = wordColors(mapLook({ dark, satellite }), colors);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const id of [SRC, LIT_LAYER]) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, "text-color", text);
      map.setPaintProperty(id, "text-halo-color", halo);
    }
  }, [map, text, halo]);
  return null;
}
