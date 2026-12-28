"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { onPaint, thePainter } from "@/lib/zones/painter";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useLayerClick } from "./use-layer-click";
import { useGeoJsonLayers } from "./use-geojson-source";
import { warningFeatures, WARNINGS_SRC, warningLayers } from "./warnings-style";

const BY_ID = { promoteId: "id" };

/** Hazard polygons styled with official hazard colours (NWS storm-based warnings plus everything on the hazard map). */
export function WarningsLayer({
  alerts,
  selectedId,
  onSelect,
  elsewhere,
}: {
  alerts: WeatherAlert[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Official kinds something else on the map draws. A stable set. */
  elsewhere?: ReadonlySet<string>;
}) {
  const painter = useSyncExternalStore(onPaint, thePainter, thePainter);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- drawn anew with finer shapes
  const data = useMemo(() => warningFeatures(alerts, elsewhere), [alerts, elsewhere, painter]);

  const { map, dark } = useMapContext();
  useGeoJsonLayers(WARNINGS_SRC, data, (font) => warningLayers(font, dark), SLOTS.warnings, BY_ID);

  useEffect(() => {
    if (mapAlive(map) && map.getLayer("warn-spotter-label")) map.moveLayer("warn-spotter-label", SLOTS.words);
  }, [map]);
  useEffect(() => (map ? painter?.watch(map, alerts) : undefined), [map, painter, alerts]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const id of ["warn-selected-edge", "warn-selected"]) if (map.getLayer(id)) map.setFilter(id, ["==", ["get", "id"], selectedId ?? ""]);
  }, [map, selectedId]);

  useLayerClick(["warn-fill"], (e) => {
    // The topmost one: a storm-based warning wins over the watch or advisory under it.
    const [top] = [...(e.features ?? [])].sort((a, b) => b.properties.order - a.properties.order);
    const id = top?.properties.id;
    if (typeof id === "string") onSelect(id);
  });
  return null;
}
