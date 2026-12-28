"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { warningKind } from "@/lib/warning-advice";
import { onPaint, thePainter } from "@/lib/zones/painter";
import { useAppStore } from "@/store/app-store";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { LayerPart } from "./layer-part";
import { useLayerClick } from "./use-layer-click";
import { useGeoJsonLayers } from "./use-geojson-source";
import { lookOf, SELECTED, warningFeatures, WARNINGS_SRC, warningLayers } from "./warnings-style";

const BY_ID = { promoteId: "id" };
const loadTicks = () => import("./flood-ticks").then((m) => m.FloodTicks);

interface Props {
  alerts: WeatherAlert[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Official kinds something else on the map draws. A stable set. */
  elsewhere?: ReadonlySet<string>;
}

/** The flash floods' ticks (./flood-ticks), after the lines they lie under. */
export function WarningsLayer(props: Props) {
  const { alerts, elsewhere } = props;
  const safeColors = useAppStore((s) => s.radar.safeColors);
  const floods = useMemo(() => (safeColors ? alerts.filter((a) => a.geometry && warningKind(a) === "flashFlood" && lookOf(a, elsewhere) === "storm") : []), [alerts, elsewhere, safeColors]);
  return (
    <>
      <Warnings {...props} />
      <LayerPart load={loadTicks} on={floods.length > 0} props={{ floods }} />
    </>
  );
}

/** Hazard polygons styled with official hazard colours (NWS storm-based warnings plus everything on the hazard map). */
function Warnings({ alerts, selectedId, onSelect, elsewhere }: Props) {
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
    for (const id of SELECTED) if (map.getLayer(id)) map.setFilter(id, ["==", ["get", "id"], selectedId ?? ""]);
  }, [map, selectedId]);

  useLayerClick(["warn-fill"], (e) => {
    // The topmost one: a storm-based warning wins over the watch or advisory under it.
    const [top] = [...(e.features ?? [])].sort((a, b) => b.properties.order - a.properties.order);
    const id = top?.properties.id;
    if (typeof id === "string") onSelect(id);
  });
  return null;
}
