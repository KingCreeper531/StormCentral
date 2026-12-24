"use client";

import type { MapGeoJSONFeature, MapLayerMouseEvent, MapMouseEvent, Map as MlMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { mapAlive, useMapContext } from "../map-view";

/** Maps where a tool (the measuring tool) has the clicks for now: their layers select nothing meanwhile. */
const claimed = new WeakSet<MlMap>();
export function claimClicks(map: MlMap, on: boolean) {
  if (on) claimed.add(map);
  else claimed.delete(map);
}

/** What a click on some of a map's layers does. False: it has nothing to say about this mark, so what's under it gets the click. */
export type LayerClick = (e: MapLayerMouseEvent) => boolean | void;

interface Target {
  ids: readonly string[];
  click: LayerClick;
}
/** Every map's layers that answer a click, whichever component drew them. */
const targets = new WeakMap<MlMap, Set<Target>>();

/** What people mean when they press a little beside it: the outline of a storm's warning, and a storm. */
const MEANT = ["warn-fill", "cell-dot"];
/** An old report answers a press on its picture only (px from its middle), not on the room around it, where a storm's warning or a storm is this near. */
const PICTURE = 12;
const BESIDE = [6, 14, 22];

/** The nearest storm's warning or storm around a press that hit nothing (within 14 px), or an old report's edge. */
function beside(map: MlMap, { x, y }: MapMouseEvent["point"], hit: MapGeoJSONFeature | undefined, layers: string[]): MapGeoJSONFeature[] {
  if (hit) {
    if (!hit.properties?.old || hit.geometry.type !== "Point") return [];
    const at = map.project(hit.geometry.coordinates as [number, number]);
    if (Math.hypot(at.x - x, at.y - y) <= PICTURE) return [];
  }
  const meant = layers.filter((id) => MEANT.includes(id));
  if (meant.length)
    for (const r of BESIDE.slice(0, hit ? 3 : 2)) {
      // Not the wash of a watch or an advisory, which can cover a state.
      const near = map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: meant }).filter((f) => f.layer.id !== "warn-fill" || f.properties.look === "storm");
      if (near.length) return near;
    }
  return [];
}

/** One click has one answer: the topmost mark there, as it's seen, and not the layer that was switched on last. */
function onMapClick(e: MapMouseEvent) {
  const map = e.target;
  const all = [...(targets.get(map) ?? [])];
  if (claimed.has(map) || !all.length) return;
  const layers = all.flatMap((x) => x.ids).filter((id) => map.getLayer(id));
  if (!layers.length) return;
  // MapLibre lists the topmost first.
  const on = map.queryRenderedFeatures(e.point, { layers });
  const near = beside(map, e.point, on[0], layers);
  const hits = near.length ? near : on;
  const asked = new Set<Target>();
  for (const hit of hits) {
    const owner = all.find((x) => x.ids.includes(hit.layer.id));
    if (!owner || asked.has(owner)) continue;
    asked.add(owner);
    const own = hits.filter((f) => owner.ids.includes(f.layer.id));
    if (owner.click(Object.assign(e, { features: own }) as MapLayerMouseEvent) !== false) return;
  }
}

function answerClicks(map: MlMap, target: Target): () => void {
  const set = targets.get(map) ?? new Set();
  targets.set(map, set);
  if (!set.size) map.on("click", onMapClick);
  set.add(target);
  return () => {
    set.delete(target);
    if (!set.size && mapAlive(map)) map.off("click", onMapClick);
  };
}

/** Click + pointer-cursor behaviour for one or more interactive layers. Where marks lie on top of each other, only the topmost gets the click. */
export function useLayerClick(layerIds: string[], onClick: LayerClick) {
  const { map } = useMapContext();
  const cb = useRef(onClick);
  useEffect(() => {
    cb.current = onClick;
  });
  const key = layerIds.join("|");
  useEffect(() => {
    if (!map || !key) return;
    const ids = key.split("|");
    const stop = answerClicks(map, { ids, click: (e) => cb.current(e) });
    const cursor = (c: string) => () => {
      if (!claimed.has(map)) map.getCanvas().style.cursor = c;
    };
    const enter = cursor("pointer");
    const leave = cursor("");
    for (const id of ids) {
      map.on("mouseenter", id, enter);
      map.on("mouseleave", id, leave);
    }
    return () => {
      stop();
      if (!mapAlive(map)) return;
      for (const id of ids) {
        map.off("mouseenter", id, enter);
        map.off("mouseleave", id, leave);
      }
    };
  }, [map, key]);
}
