"use client";

import type { AddLayerObject } from "maplibre-gl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { inkOf, streetKinds, streetLines, type StreetKind } from "@/lib/map/street-lines";
import { untilThere } from "@/lib/until-there";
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

/** Which lines a map draws, from the start (MapView: `streets`). */
export function useStreetKinds(onAir: boolean): StreetKind[] {
  const on = useMapStyleStore((s) => s.style.streetLines);
  const counties = useMapStyleStore((s) => s.style.counties.show !== "off");
  const saveData = useSyncExternalStore(onConnection, savesData, () => false);
  return useMemo(() => streetKinds({ on, onAir, saveData, counties }), [on, onAir, saveData, counties]);
}

/** Comes after the map: the main roads are drawn where there's no freeway. */
const farRoads = untilThere(() => import("./far-roads").then((m) => m.mainRoadsWhereNoFreeway));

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
