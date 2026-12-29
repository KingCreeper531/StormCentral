"use client";

import { useEffect, useMemo } from "react";
import { mapLook } from "@/lib/map-mark-colors";
import { sitesGeoJson } from "@/lib/radar/site-utils";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { ensureSiteRing } from "./mark-images";
import { sitePaint, SITES_SRC, siteLayers } from "./sites-style";
import { useLayerClick } from "./use-layer-click";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

/**
 * WSR-88D sites: click one to switch to its single-site Level-III data. The one in use is a ring in a ring with its
 * name beside it: smaller than the place marker and with no accent centre, and never square like an official report.
 */
export function SitesLayer({ selected, onSelect, all = true }: { selected: string | null; onSelect: (icao: string) => void; /** Off: only the one in use. */ all?: boolean }) {
  const data = useMemo(() => sitesGeoJson(), []);
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  // The icon before the layers below are added (effects run in order).
  useEffect(() => {
    if (mapAlive(map)) ensureSiteRing(map, colors);
  }, [map, colors]);
  useGeoJsonLayers(SITES_SRC, data, siteLayers, SLOTS.sites);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [layer, property, value] of sitePaint(mapLook({ dark, satellite }), colors)) if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
  }, [map, dark, satellite, colors]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer("site-selected")) return;
    map.setFilter("site-selected", ["==", ["get", "icao"], selected ?? ""]);
    for (const id of ["site-dot", "site-label"]) {
      map.setFilter(id, ["!=", ["get", "icao"], selected ?? ""]);
      map.setLayoutProperty(id, "visibility", all ? "visible" : "none");
    }
  }, [map, selected, all]);
  useLayerClick(["site-dot", "site-selected"], (e) => {
    const icao = e.features?.[0]?.properties?.icao;
    if (typeof icao === "string") onSelect(icao);
  });
  return null;
}
