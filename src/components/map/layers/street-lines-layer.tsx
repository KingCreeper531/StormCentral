"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { inkOf, streetLines } from "@/lib/map/street-lines";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";

/** Streets and houses as thin lines over the radar when zoomed in (lib/map/street-lines.ts). On air only the larger roads. */
export function StreetLinesLayer({ onAir = false }: { onAir?: boolean }) {
  const { map, baseLayers, dark, satellite, setCountiesOver } = useMapContext();
  const kinds = useStreetKinds(onAir);
  const ink = inkOf(dark, useMapStyleStore((s) => s.style.basemap), satellite);
  const chosen = useMapStyleStore((s) => s.style);
  const counties = (onAir ? airMapStyle(chosen, dark || satellite) : chosen).counties;
  const { color, width } = counties;
  const layers = useMemo(() => streetLines(baseLayers, kinds, ink, { color, width }), [baseLayers, kinds, ink, color, width]);
  // The basemap keeps its own where there's nothing over the radar to stand in for them.
  const countiesOver = layers.some((l) => l.id.startsWith("street-county"));
  useEffect(() => {
    setCountiesOver(countiesOver);
    return () => setCountiesOver(false);
  }, [setCountiesOver, countiesOver]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    // When the map opens they're in its style already (lib/map/dress).
    for (const l of layers) if (!map.getLayer(l.id)) map.addLayer(l as unknown as AddLayerObject, SLOTS.streets);
    return () => {
      if (mapAlive(map)) for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
    };
  }, [map, layers]);

  return null;
}
