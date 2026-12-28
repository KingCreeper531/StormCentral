"use client";

import type { FeatureCollection } from "geojson";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { pointsAtHome } from "@/lib/past-tornadoes/format";
import { yearOf } from "@/lib/past-tornadoes/view";
import { usePastInView, type Known } from "@/hooks/use-past-in-view";
import type { BBox } from "@/lib/geo";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";

/**
 * Where tornadoes went since 2008, close in: thin brown lines with their year, under every warning and name. A brown
 * nothing of now has, and that no road has either. Dashed where only the official start and end are known. A press opens its page. One
 * that would point at a home where somebody died has no line (pointsAtHome).
 * While a tornado or severe thunderstorm warning
 * touches the view, or nobody knows whether one does, there are none (use-past-in-view).
 */
export function PastPathsLayer({ known }: { known: Known }) {
  const { map, dark, satellite } = useMapContext();
  const router = useRouter();
  const [view, setView] = useState<BBox | null>(null);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const look = () => {
      const b = map.getBounds();
      setView({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
    };
    look();
    map.on("moveend", look);
    return () => void map.off("moveend", look);
  }, [map]);
  const { list } = usePastInView(view, known);
  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: list.filter((n) => !pointsAtHome(n.tornado)).map(({ tornado: x, file }) => ({
        type: "Feature",
        properties: { to: `/history/tornado?f=${file}&i=${x.i}`, year: yearOf(x), strong: x.r >= 2, known: !!x.path },
        geometry: { type: "LineString", coordinates: (x.path ?? [x.start, x.end]).map((p) => [p.lon, p.lat]) },
      })),
    }),
    [list],
  );
  const line = dark || satellite ? "#a98c69" : "#80633f";
  const edge = dark || satellite ? "#0e0f11" : "#ffffff";
  useGeoJsonLayers(
    "past-paths",
    data,
    (font) => [
      { id: "past-paths-edge", type: "line", source: "past-paths", layout: { "line-cap": "round" }, paint: { "line-color": edge, "line-width": ["case", ["get", "strong"], 4.5, 3.5], "line-opacity": 0.6 } },
      ...([true, false] as const).map((known) => ({ id: known ? "past-paths" : "past-paths-ends", type: "line" as const, source: "past-paths", filter: ["==", ["get", "known"], known] as ["==", ["get", string], boolean], paint: { "line-color": line, "line-width": ["case", ["get", "strong"], 2, 1.25] as ["case", ["get", string], number, number], ...(!known && { "line-dasharray": [2, 3] }) } })),
      // Room for a finger.
      { id: "past-paths-room", type: "line", source: "past-paths", minzoom: 9, paint: { "line-width": 18, "line-opacity": 0 } },
      { id: "past-paths-year", type: "symbol", source: "past-paths", minzoom: 9, layout: { "symbol-placement": "line-center", "text-field": ["get", "year"], "text-font": font, "text-size": 12, "text-offset": [0, -0.8], "text-padding": 6 }, paint: { "text-color": line, "text-halo-color": edge, "text-halo-width": 1.5 } },
    ],
    SLOTS.signs,
  );
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [id, prop, color] of [["past-paths-edge", "line-color", edge], ["past-paths", "line-color", line], ["past-paths-ends", "line-color", line], ["past-paths-year", "text-color", line], ["past-paths-year", "text-halo-color", edge]] as const) if (map.getLayer(id)) map.setPaintProperty(id, prop, color);
  }, [map, line, edge]);
  useLayerClick(["past-paths-room"], (e) => {
    const to = e.features?.[0]?.properties?.to;
    if (typeof to === "string") router.push(to);
  });
  return null;
}
