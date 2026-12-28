"use client";

import type { FeatureCollection } from "geojson";
import { useEffect, useMemo, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { BBox } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { type Crossing, CROSSINGS_ZOOM, crossingWords, inFloods, loadCrossings } from "@/lib/water-marks/crossings";
import { askAgain } from "@/lib/until-there";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";
import { useWaterSign } from "./water-sign";
import { WaterCard } from "./water-card";

const SRC = "crossings";
/** What takes the tap, invisible: over the area of the warning, which would take it otherwise, and with room for a finger. */
const HIT = "crossings-hit";
const idOf = (c: Crossing) => `${c.lon},${c.lat}`;

/** Roads that go under water in floods, from zoom 11 and only inside an open flood warning or watch (`floods`). Under the warnings themselves and every sign of a storm. */
export function CrossingsLayer({ floods }: { floods: readonly WeatherAlert[] }) {
  const t = useT();
  const { map } = useMapContext();
  const [all, setAll] = useState<Crossing[] | null>(null);
  const [view, setView] = useState<BBox | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const look = () => {
      const b = map.getBounds();
      setView(map.getZoom() < CROSSINGS_ZOOM ? null : { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
    };
    look();
    map.on("moveend", look);
    return () => void (mapAlive(map) && map.off("moveend", look));
  }, [map]);

  const wanted = !!view && !all;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    let calledOff = () => {};
    const load = () =>
      void loadCrossings().then(
        (list) => gone || setAll(list),
        () => {
          if (!gone) calledOff = askAgain(load);
        },
      );
    load();
    return () => {
      gone = true;
      calledOff();
    };
  }, [wanted]);

  const shown = useMemo(() => (all && view ? inFloods(all, floods, view) : []), [all, view, floods]);
  const data = useMemo<FeatureCollection>(() => ({ type: "FeatureCollection", features: shown.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c.lon, c.lat] }, properties: { id: idOf(c) } })) }), [shown]);
  const sign = useWaterSign("crossing");
  useGeoJsonLayers(
    SRC,
    data,
    () => [{ id: SRC, type: "symbol", source: SRC, minzoom: CROSSINGS_ZOOM, layout: { "icon-image": sign, "icon-allow-overlap": true } }],
    SLOTS.signs,
  );
  useGeoJsonLayers(HIT, data, () => [{ id: HIT, type: "circle", source: HIT, minzoom: CROSSINGS_ZOOM, paint: { "circle-opacity": 0, "circle-radius": 16 } }], SLOTS.tracks);
  useLayerClick([HIT], (e) => {
    const id = e.features?.[0]?.properties.id as string | undefined;
    if (!id) return false;
    setOpen(id);
  });

  const c = shown.find((x) => idOf(x) === open);
  if (!c) return null;
  return (
    <WaterCard title={crossingWords(c, t)} onClose={() => setOpen((id) => (id === idOf(c) ? null : id))}>
      <p>{c.often ? t("Bridge inspectors rate it as going under more often than every 3 years. Whether it is under water now isn't known here.") : t("Bridge inspectors rate it as going under every few years. Whether it is under water now isn't known here.")}</p>
      <p className="text-ink">{t("A crossing without a mark can flood too. Turn around when there is water on the road.")}</p>
      <p className="text-xs">{t("US DOT bridge inventory, 2025")}</p>
    </WaterCard>
  );
}
