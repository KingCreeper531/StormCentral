"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import { streetLines } from "@/lib/map/street-lines";
import { mapAlive, SLOTS, useMapContext } from "../map-context";

/** Streets and houses as thin lines over the radar when zoomed in (lib/map/street-lines.ts). On air only the larger roads. */
export function StreetLinesLayer({ onAir = false }: { onAir?: boolean }) {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const kinds = useStreetKinds(onAir, satellite);
  const light = !dark && !satellite;
  const layers = useMemo(() => streetLines(baseLayers, kinds, light), [baseLayers, kinds, light]);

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
