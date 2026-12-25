"use client";

import type { AddLayerObject, FilterSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { BUILDINGS_3D_ID, buildings3dFilter, buildings3dFrom, buildings3dLayer, buildings3dPaint } from "@/lib/map/buildings-3d";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

const MAX_ZOOM = 24;

/** The buildings standing up (lib/map/buildings-3d). Mounted while they're on; they need no tiles the flat ones haven't loaded. */
export function Buildings3dLayer() {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const [level, setLevel] = useState<FrameLevel>("full");
  const look = useRef({ dark, satellite, level });
  useEffect(() => {
    look.current = { dark, satellite, level };
  });
  useEffect(() => (map ? frameBudget(map).join(BUILDINGS_3D_ID, setLevel) : undefined), [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || map.getLayer(BUILDINGS_3D_ID) || !map.getSource(layer.source as string)) return;
    map.addLayer(layer as unknown as AddLayerObject, map.getLayer(SLOTS.buildings) ? SLOTS.buildings : undefined);
    return () => {
      if (mapAlive(map) && map.getLayer(BUILDINGS_3D_ID)) map.removeLayer(BUILDINGS_3D_ID);
    };
  }, [map, baseLayers]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    for (const [prop, value] of Object.entries(buildings3dPaint({ dark, satellite }))) map.setPaintProperty(BUILDINGS_3D_ID, prop as "fill-extrusion-color", value as never);
  }, [map, baseLayers, dark, satellite]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    map.setFilter(BUILDINGS_3D_ID, buildings3dFilter(level) as FilterSpecification);
    map.setLayerZoomRange(BUILDINGS_3D_ID, buildings3dFrom(level), MAX_ZOOM);
  }, [map, baseLayers, level]);
  return null;
}
