"use client";

import type { AddLayerObject, GeoJSONSource, GeoJSONSourceSpecification, Map as MlMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { Feature, FeatureCollection } from "geojson";
import type { Box } from "@/lib/geo-box";
import { nextStep } from "@/lib/map/feature-steps";
import { sameFeatures } from "@/lib/map/same-features";
import { mapAlive, useMapContext } from "../map-context";

/** Adds one of our own layers. MapLibre would check it against the whole style, written out anew for each: that's for styles from elsewhere. */
function addLayer(map: MlMap, layer: AddLayerObject, beforeId: string) {
  map.style.addLayer(layer, beforeId, { validate: false });
  map._update(true);
}

/** One helping of a long list (lib/map/feature-steps), in points, and the time to draw between two. */
const HELPING = 20_000;
const HELPING_MS = 120;
/** Until then a new map only gets what's in view: its one worker has the land to take apart. Moving the map ends that. */
const OPENING_MS = 2_500;
/** The view and half of it again on every side: that far a drag comes before the rest is in. */
function around(map: MlMap): Box {
  const b = map.getBounds();
  const [w, h] = [(b.getEast() - b.getWest()) / 2, (b.getNorth() - b.getSouth()) / 2];
  return [b.getWest() - w, b.getSouth() - h, b.getEast() + w, b.getNorth() + h];
}

/**
 * Creates a GeoJSON source + layers once, then streams data updates through
 * setData (no layer teardown → no flicker). `source` adds options such as
 * clustering; like the layers, it's read once per mount. Data that says what
 * the map has already isn't sent: its worker would build it all up again.
 *
 * With `promoteId` (a property holding each one's id) a long list goes over in helpings, what's in view first, and
 * later only what changed. Its layers need a sort key then: the order of the list is lost.
 */
export function useGeoJsonLayers(
  sourceId: string,
  data: FeatureCollection,
  layers: (font: string[]) => AddLayerObject[],
  beforeId: string,
  source?: Omit<GeoJSONSourceSpecification, "type" | "data">,
) {
  const { map, font } = useMapContext();
  const latest = useRef(data);
  /** What the map has. */
  const sent = useRef<FeatureCollection | null>(null);
  const has = useRef(new Map<string, Feature>());
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const opening = useRef(false);
  const key = typeof source?.promoteId === "string" ? source.promoteId : null;
  useEffect(() => {
    latest.current = data;
  });

  useEffect(() => {
    if (!map) return;
    sent.current = latest.current;
    let first = latest.current;
    let opened: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      map.off("movestart", open);
      clearTimeout(opened);
      opening.current = false;
      helping(map);
    };
    if (key) {
      has.current = new Map();
      first = { type: "FeatureCollection", features: nextStep(has.current, first.features, key, { inView: around(map), points: 0 }).add };
      opening.current = true;
      opened = setTimeout(open, OPENING_MS);
      map.on("movestart", open);
    }
    // Still there from before: used again, as a second one of its name would throw.
    if (!map.getSource<GeoJSONSource>(sourceId)?.setData(first)) map.addSource(sourceId, { ...source, type: "geojson", data: first });
    for (const l of layers(font)) addLayer(map, l, beforeId);
    return () => {
      sent.current = null;
      clearTimeout(later.current);
      clearTimeout(opened);
      if (!mapAlive(map)) return;
      map.off("movestart", open);
      // Ours, and what others draw from it (the outlines over a storm in 3D): with one of them left the source would stay.
      for (const id of map.getLayersOrder()) if (map.getLayer(id)?.source === sourceId) map.removeLayer(id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
    // Layer specs are static per mount by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, sourceId]);

  function helping(on: MlMap) {
    clearTimeout(later.current);
    const to = mapAlive(on) ? on.getSource<GeoJSONSource>(sourceId) : undefined;
    if (!to || !key) return;
    const { remove, add, more } = nextStep(has.current, latest.current.features, key, { inView: around(on), points: opening.current ? 0 : HELPING });
    if (remove.length || add.length) void to.updateData({ remove, add });
    if (more && !opening.current) later.current = setTimeout(() => helping(on), HELPING_MS);
  }

  useEffect(() => {
    if (sent.current && (sent.current === data || (!key && sameFeatures(sent.current, data)))) return;
    const to = map?.getSource(sourceId) as GeoJSONSource | undefined;
    if (!map || !to) return;
    sent.current = data;
    if (key) helping(map);
    else to.setData(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, sourceId, data]);

  return map;
}
