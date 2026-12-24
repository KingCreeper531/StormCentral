"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { streetKinds, streetLines } from "@/lib/map/street-lines";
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

/** Streets and houses as thin lines over the radar when zoomed in (lib/map/street-lines.ts). On air only the larger roads. */
export function StreetLinesLayer({ onAir = false }: { onAir?: boolean }) {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const on = useMapStyleStore((s) => s.style.streetLines);
  const saveData = useSyncExternalStore(onConnection, savesData, () => false);
  const light = !dark && !satellite;
  const layers = useMemo(() => streetLines(baseLayers, streetKinds({ on, onAir, satellite, saveData }), light), [baseLayers, on, onAir, satellite, saveData, light]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const l of layers) map.addLayer(l as unknown as AddLayerObject, SLOTS.streets);
    return () => {
      if (mapAlive(map)) for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
    };
  }, [map, layers]);

  return null;
}
