"use client";

import type { Feature, FeatureCollection, Position } from "geojson";
import type { AddLayerObject, ExpressionSpecification } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useAlertText } from "@/hooks/later-queries";
import type { WeatherAlert } from "@/lib/api/types";
import type { PolygonalGeometry } from "@/lib/geo";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { inside, sameRiver } from "@/lib/river-line";
import { riverOf } from "@/lib/rivers";
import { basemapSource } from "../basemap-places";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

const SRC = "river-lit";
/** The lines' blue: at least 4.5 to 1 against its edge, light on a dark map and dark on a light one. */
const BLUE = { light: "#1668a8", dark: "#7cc0ff", satellite: "#7cc0ff" } as const;
const width = (add: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 8, 1.8 + add, 12, 2.6 + add, 16, 4 + add];
const layers = (): AddLayerObject[] =>
  (["river-lit-edge", "river-lit"] as const).map((id, i) => ({ id, type: "line", source: SRC, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-width": width(i ? 0 : 2.6), "line-opacity": i ? 1 : 0.85 } }));
const NONE: readonly Position[][] = [];

/**
 * The river an open flood warning names, lit on the map: a thin line over the radar, along the map's own water line and
 * only inside the warned area. It says which water is meant, not how far the flood goes: the line has the river's
 * course, no width of water. Where the map has no line by that name, nothing is lit, never the nearest one. Our own
 * map's lines have names from zoom 9; months cut before that rule (own-map/trim) have them from zoom 11.
 */
export function RiverLayer({ alert: a }: { alert: WeatherAlert }) {
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  // The map's quick list has warnings without their words.
  const text = useAlertText(a.description ? null : a).data?.alert?.description;
  const river = useMemo(() => riverOf({ ...a, description: a.description || text || "" })?.river ?? null, [a, text]);
  const area = a.geometry;
  const [found, setFound] = useState<{ of: string; lines: readonly Position[][] } | null>(null);
  const of = `${a.id} ${river}`;

  useEffect(() => {
    if (!mapAlive(map) || !river || !area) return;
    const is = sameRiver(river);
    let last = "";
    const read = () => {
      const source = mapAlive(map) && basemapSource(map)?.[0];
      if (!source || !map.getSource(source)) return;
      const lines = ["water", "waterway"].flatMap((sourceLayer) => map.querySourceFeatures(source, { sourceLayer })).flatMap((f) => linesOf(f, is, area));
      // The same as before: a new list would draw, and settle the map, and it would never rest.
      const now = JSON.stringify(lines);
      if (now === last) return;
      last = now;
      setFound({ of, lines });
    };
    read();
    map.on("idle", read);
    return () => void map.off("idle", read);
  }, [map, river, area, of]);

  const lines = found?.of === of ? found.lines : NONE;
  const data = useMemo<FeatureCollection>(() => ({ type: "FeatureCollection", features: lines.length ? [{ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines as Position[][] } }] : [] }), [lines]);
  useGeoJsonLayers(SRC, data, layers, SLOTS.tracks);
  const look = mapLook({ dark, satellite });
  const { halo } = wordColors(look, colors);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [id, color] of [["river-lit-edge", halo], ["river-lit", BLUE[look]]] as const) if (map.getLayer(id)) map.setPaintProperty(id, "line-color", color);
  }, [map, look, halo]);
  return null;
}

function linesOf(f: Pick<Feature, "geometry" | "properties">, is: ReturnType<typeof sameRiver>, area: PolygonalGeometry): Position[][] {
  const { geometry: g, properties: p } = f;
  if ((g.type !== "LineString" && g.type !== "MultiLineString") || !is([p?.name, p?.["name:en"], p?.name_en])) return [];
  return (g.type === "LineString" ? [g.coordinates] : g.coordinates).flatMap((l) => inside(l, area));
}
