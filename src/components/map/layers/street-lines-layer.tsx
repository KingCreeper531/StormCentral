"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { streetKinds, streetLines, type StreetKind } from "@/lib/map/street-lines";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

type SavingConnection = EventTarget & { saveData?: boolean };
/** Safari and Firefox don't have it. */
const connection = () => (navigator as Navigator & { connection?: SavingConnection }).connection;
const onConnection = (changed: () => void) => {
  const c = connection();
  c?.addEventListener("change", changed);
  return () => c?.removeEventListener("change", changed);
};
const savesData = () => !!connection()?.saveData;

/** Which lines a map draws; without `satellite` those it opens with (MapView: `streets`). */
export function useStreetKinds(onAir: boolean, satellite = false): StreetKind[] {
  const on = useMapStyleStore((s) => s.style.streetLines);
  const saveData = useSyncExternalStore(onConnection, savesData, () => false);
  return useMemo(() => streetKinds({ on, onAir, satellite, saveData }), [on, onAir, satellite, saveData]);
}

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
