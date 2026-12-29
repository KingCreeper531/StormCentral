"use client";

import type { Point } from "geojson";
import type { MapGeoJSONFeature, MapLayerMouseEvent, MapMouseEvent, Map as MlMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { mapAlive, useMapContext } from "../map-context";

/** Maps where a tool (the measuring tool) has the clicks for now: their layers select nothing meanwhile. */
const claimed = new WeakSet<MlMap>();
export function claimClicks(map: MlMap, on: boolean) {
  if (on) claimed.add(map);
  else claimed.delete(map);
}

/** Where the ground begins on a map tilted down to the horizon, pixels from its top (./tilt-layer says so). */
export const skyline = new WeakMap<MlMap, () => number>();
/** A box around a press for what lies beside it. Null for one on the sky; and it never reaches into that: MapLibre turns such a box inside out, and finds what lies elsewhere. */
export function boxAround(map: MlMap, { x, y }: { x: number; y: number }, reach: number): [[number, number], [number, number]] | null {
  const top = skyline.get(map)?.() || -Infinity;
  return y < top ? null : [[x - reach, Math.max(y - reach, top)], [x + reach, y + reach]];
}

/** What a click on some of a map's layers does. False: it has nothing to say about this mark, so what's under it gets the click. */
export type LayerClick = (e: MapLayerMouseEvent) => boolean | void;

interface Target {
  ids: readonly string[];
  click: LayerClick;
}
/** Every map's layers that answer a click, whichever component drew them. */
const targets = new WeakMap<MlMap, Set<Target>>();

/**
 * The nearest outline of a storm's warning, or storm, around a press that hit nothing (within 14 px) or only the room
 * around an old report: that one answers a press on its picture (12 px from its middle), and leaves the rest to a storm
 * within 22 px.
 */
function beside(map: MlMap, { x, y }: MapMouseEvent["point"], hit: MapGeoJSONFeature | undefined, layers: string[]): MapGeoJSONFeature[] {
  const at = hit?.properties.old && map.project((hit.geometry as Point).coordinates as [number, number]);
  if (hit && (!at || Math.hypot(at.x - x, at.y - y) <= 12)) return [];
  const meant = layers.filter((id) => id === "warn-fill" || id === "cell-dot");
  for (const r of meant[0] ? (hit ? [6, 14, 22] : [6, 14]) : []) {
    // Not the wash of a watch or an advisory, which can cover a state.
    const near = map.queryRenderedFeatures(boxAround(map, { x, y }, r)!, { layers: meant }).filter((f) => f.layer.id !== "warn-fill" || f.properties.look === "storm");
    if (near[0]) return near;
  }
  return [];
}

/** One click has one answer: the topmost mark there, as it's seen, and not the layer that was switched on last. */
function onMapClick(e: MapMouseEvent) {
  const map = e.target;
  const all = [...(targets.get(map) ?? [])];
  if (claimed.has(map) || !all.length || !boxAround(map, e.point, 0)) return;
  const layers = all.flatMap((x) => x.ids).filter((id) => map.getLayer(id));
  if (!layers.length) return;
  // MapLibre lists the topmost first.
  const on = map.queryRenderedFeatures(e.point, { layers });
  // Another country's wash is no hit there: just beside a US storm's outline that storm is still what's meant.
  const near = beside(map, e.point, on.find((f) => !f.layer.id.startsWith("world-")), layers);
  const hits = near[0] ? near : on;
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
