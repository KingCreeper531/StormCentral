"use client";

import { useEffect, useRef } from "react";
import { STILL } from "@/hooks/use-media-query";
import { buildings3dLayer } from "@/lib/map/buildings-3d";
import { castAt, CityShadows, shadowsBefore } from "@/lib/map/city-shadows";
import { mapAlive, useMapContext } from "../map-context";

/** The sun goes on: a degree in four minutes. */
const SUN_MS = 5 * 60_000;

/** The shadows of the buildings in 3D (lib/map/city-shadows). Mounted while there may be any. `at`: the time on the map, null for now. */
export function CityShadowsLayer({ at }: { at: number | null }) {
  const { map, baseLayers } = useMapContext();
  const layer = useRef<CityShadows | null>(null);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const houses = buildings3dLayer(baseLayers, { dark: false, satellite: false, terrain: false, weather: false, level: "full" });
    if (!houses) return;
    const made = new CityShadows(houses.source as string, houses["source-layer"] as string, () => matchMedia(STILL).matches);
    map.addLayer(made, shadowsBefore(map.getLayersOrder().map((id) => ({ id, type: (map.getLayer(id)?.type ?? "") as string }))));
    layer.current = made;
    return () => {
      layer.current = null;
      if (mapAlive(map) && map.getLayer(made.id)) map.removeLayer(made.id);
    };
  }, [map, baseLayers]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const shine = () => {
      const { lat, lng } = map.getCenter();
      layer.current?.set(castAt(new Date(at ?? Date.now()), lat, lng));
    };
    shine();
    map.on("moveend", shine);
    const timer = setInterval(shine, SUN_MS);
    return () => {
      map.off("moveend", shine);
      clearInterval(timer);
    };
  }, [map, baseLayers, at]);
  return null;
}
