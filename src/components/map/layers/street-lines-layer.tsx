"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import { inkOf, streetLines } from "@/lib/map/street-lines";
import type { MapStyle } from "@/lib/map/style";
import { untilThere } from "@/lib/until-there";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";

/** Comes after the map: the main roads are drawn where there's no freeway. */
const farRoads = untilThere(() => import("./far-roads").then((m) => m.mainRoadsWhereNoFreeway));

/** Streets and houses as thin lines over the radar when zoomed in (lib/map/street-lines.ts). On air (`onAir`: the basemap's look there) only the larger roads. */
export function StreetLinesLayer({ onAir }: { onAir?: (style: MapStyle, dark: boolean) => MapStyle }) {
  const { map, baseLayers, dark, satellite, setCountiesOver } = useMapContext();
  const kinds = useStreetKinds(!!onAir);
  const ink = inkOf(dark, useMapStyleStore((s) => s.style.basemap), satellite);
  const chosen = useMapStyleStore((s) => s.style);
  const counties = (onAir ? onAir(chosen, dark || satellite) : chosen).counties;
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
    const far = layers.find((l) => l.id === "street-far-line");
    let gone = false;
    let stop: (() => void) | undefined;
    if (far) void farRoads().then((start) => void (gone || (stop = start(map, far.source, ink))));
    return () => {
      gone = true;
      stop?.();
      if (mapAlive(map)) for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
    };
  }, [map, layers, ink]);

  return null;
}
