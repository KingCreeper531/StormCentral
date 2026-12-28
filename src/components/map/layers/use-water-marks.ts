"use client";

import type { FeatureCollection } from "geojson";
import { useEffect, useMemo, useState } from "react";
import type { BBox } from "@/lib/geo";
import { askAgain } from "@/lib/until-there";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";
import { useWaterSign, type WaterSign } from "./water-sign";

interface Point {
  lon: number;
  lat: number;
}

/** What the map shows, from a zoom on; null farther out. */
export function useViewFrom(zoom: number): (BBox & { /** Degrees of longitude to a pixel. */ pixel: number }) | null {
  const { map } = useMapContext();
  const [view, setView] = useState<ReturnType<typeof useViewFrom>>(null);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const look = () => {
      const b = map.getBounds();
      setView(map.getZoom() < zoom ? null : { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth(), pixel: 360 / (512 * 2 ** map.getZoom()) });
    };
    look();
    map.on("moveend", look);
    return () => void (mapAlive(map) && map.off("moveend", look));
  }, [map, zoom]);
  return view;
}

/** What one of the lists in lib/water-marks has for a view, once it's wanted (`load`: null while it isn't). The last answer stays while the next is on its way; a load that fails is tried again until it's there. */
export function useWaterList<T>(load: (() => Promise<T[]>) | null): { list: T[] | null; failed: boolean } {
  const [list, setList] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!load) return;
    let gone = false;
    let calledOff = () => {};
    const ask = () =>
      void load().then(
        (got) => {
          if (gone) return;
          setList(got);
          setFailed(false);
        },
        () => {
          if (gone) return;
          setFailed(true);
          calledOff = askAgain(ask);
        },
      );
    ask();
    return () => {
      gone = true;
      calledOff();
    };
  }, [load]);
  return { list, failed: failed && !!load };
}

const idOf = (p: Point) => `${p.lon},${p.lat}`;

/** Draws small marks under the warnings and every sign of a storm. Gives the one whose card is open, and how to close it. */
export function useWaterMarks<T extends Point>(kind: WaterSign, zoom: number, shown: readonly T[]): [open: T | undefined, close: () => void] {
  const [id, setId] = useState<string | null>(null);
  const data = useMemo<FeatureCollection>(() => ({ type: "FeatureCollection", features: shown.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { id: idOf(p) } })) }), [shown]);
  const sign = useWaterSign(kind);
  const src = `${kind}-marks`;
  /** What takes the tap, invisible: over the area of the warning, which would take it otherwise. No larger than the mark: beside it the tap is the warning's. */
  const hit = `${kind}-hit`;
  useGeoJsonLayers(src, data, () => [{ id: src, type: "symbol", source: src, minzoom: zoom, layout: { "icon-image": sign, "icon-allow-overlap": true, "icon-ignore-placement": true } }], SLOTS.signs);
  useGeoJsonLayers(hit, data, () => [{ id: hit, type: "circle", source: hit, minzoom: zoom, paint: { "circle-opacity": 0, "circle-radius": 13 } }], SLOTS.tracks);
  useLayerClick([hit], (e) => {
    const on = e.features?.[0]?.properties.id as string | undefined;
    if (!on) return false;
    setId(on);
  });
  const open = shown.find((p) => idOf(p) === id);
  // The tap that closes this card may have opened another's.
  return [open, () => setId((now) => (open && now === idOf(open) ? null : now))];
}
