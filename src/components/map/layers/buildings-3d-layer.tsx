"use client";

import type { AddLayerObject, FilterSpecification, Map as MlMap } from "maplibre-gl";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { BUILDINGS_3D_ID, buildings3dBefore, buildings3dFilter, buildings3dFrom, buildings3dLayer, buildings3dPaint, type HouseColors } from "@/lib/map/buildings-3d";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { HOUSES_SOURCE } from "@/lib/own-map/style";
import { mapAlive, useMapContext } from "../map-context";
import { loadOwnMap } from "../own-map-code";

const MAX_ZOOM = 24;
/** Around a map whose buildings have colors of their own. */
export const OwnHouseColors = createContext<HouseColors | null>(null);

const layersOf = (map: MlMap) => map.getLayersOrder().map((id) => ({ id, type: map.getLayer(id)?.type ?? "" }));
/** Puts them where they belong now. Does nothing when they are there. */
function place(map: MlMap, terrain: boolean) {
  const layers = layersOf(map);
  const before = buildings3dBefore(layers, terrain);
  if (layers[layers.findIndex((l) => l.id === BUILDINGS_3D_ID) + 1]?.id !== before) map.moveLayer(BUILDINGS_3D_ID, before);
}

/** The buildings standing up (lib/map/buildings-3d). Mounted while they're on; they need no tiles the flat ones haven't loaded. */
export function Buildings3dLayer({ terrain }: { terrain: boolean }) {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const own = useContext(OwnHouseColors);
  const [measured, setLevel] = useState<FrameLevel>("full");
  // Where they are what one came to see, all of them stand, also on a slow phone: that map has nothing else to draw.
  const level = own ? "full" : measured;
  const look = useRef({ dark, satellite, terrain, level, own });
  useEffect(() => {
    look.current = { dark, satellite, terrain, level, own };
  });
  useEffect(() => (map ? frameBudget(map).join(BUILDINGS_3D_ID, setLevel) : undefined), [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || map.getLayer(BUILDINGS_3D_ID) || !map.getSource(layer.source as string)) return;
    map.addLayer(layer as unknown as AddLayerObject, buildings3dBefore(layersOf(map), look.current.terrain));
    // Abroad the houses on the map were CARTO's until now. A source that was just drawn from waits for the next picture:
    // what is asked of it before that is lost.
    if (layer.source === HOUSES_SOURCE)
      void loadOwnMap().then(
        (m) => {
          if (!mapAlive(map)) return;
          map.once("render", () => mapAlive(map) && m.ownHousesAbroad(map));
          map.triggerRepaint();
        },
        () => {},
      );
    return () => {
      if (mapAlive(map) && map.getLayer(BUILDINGS_3D_ID)) map.removeLayer(BUILDINGS_3D_ID);
    };
  }, [map, baseLayers]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    place(map, terrain);
    for (const [prop, value] of Object.entries(buildings3dPaint({ dark, satellite, terrain, own }))) map.setPaintProperty(BUILDINGS_3D_ID, prop as "fill-extrusion-color", value as never);
  }, [map, baseLayers, dark, satellite, terrain, own]);
  // On terrain a line that comes later (a storm's path one taps, a measured way) has to be under them too.
  useEffect(() => {
    if (!map || !terrain) return;
    const look = () => mapAlive(map) && map.getLayer(BUILDINGS_3D_ID) && place(map, true);
    map.on("styledata", look);
    return () => void map.off("styledata", look);
  }, [map, terrain]);
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    map.setFilter(BUILDINGS_3D_ID, buildings3dFilter(level) as FilterSpecification);
    map.setLayerZoomRange(BUILDINGS_3D_ID, buildings3dFrom(level), MAX_ZOOM);
  }, [map, baseLayers, level]);
  return null;
}
