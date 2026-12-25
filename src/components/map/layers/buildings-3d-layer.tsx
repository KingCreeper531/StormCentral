"use client";

import type { AddLayerObject, FilterSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { BUILDINGS_3D_ID, buildings3dBefore, buildings3dFilter, buildings3dFrom, buildings3dLayer, buildings3dPaint } from "@/lib/map/buildings-3d";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { HOUSES_SOURCE } from "@/lib/own-map/style";
import { mapAlive, useMapContext } from "../map-view";
import { loadOwnMap } from "../own-map-code";

const MAX_ZOOM = 24;

/** The buildings standing up (lib/map/buildings-3d). Mounted while they're on; they need no tiles the flat ones haven't loaded. */
export function Buildings3dLayer({ terrain }: { terrain: boolean }) {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const [level, setLevel] = useState<FrameLevel>("full");
  const look = useRef({ dark, satellite, terrain, level });
  useEffect(() => {
    look.current = { dark, satellite, terrain, level };
  });
  useEffect(() => (map ? frameBudget(map).join(BUILDINGS_3D_ID, setLevel) : undefined), [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || map.getLayer(BUILDINGS_3D_ID) || !map.getSource(layer.source as string)) return;
    map.addLayer(layer as unknown as AddLayerObject, buildings3dBefore(map.getLayersOrder(), look.current.terrain));
    if (layer.source === HOUSES_SOURCE) void loadOwnMap().then((m) => mapAlive(map) && m.housesAbroadChanged() && map.refreshTiles(HOUSES_SOURCE), () => {});
    return () => {
      if (mapAlive(map) && map.getLayer(BUILDINGS_3D_ID)) map.removeLayer(BUILDINGS_3D_ID);
    };
  }, [map, baseLayers]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    map.moveLayer(BUILDINGS_3D_ID, buildings3dBefore(map.getLayersOrder(), terrain));
    for (const [prop, value] of Object.entries(buildings3dPaint({ dark, satellite, terrain }))) map.setPaintProperty(BUILDINGS_3D_ID, prop as "fill-extrusion-color", value as never);
  }, [map, baseLayers, dark, satellite, terrain]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    map.setFilter(BUILDINGS_3D_ID, buildings3dFilter(level) as FilterSpecification);
    map.setLayerZoomRange(BUILDINGS_3D_ID, buildings3dFrom(level), MAX_ZOOM);
  }, [map, baseLayers, level]);
  return null;
}
