"use client";

import type { SkySpecification } from "maplibre-gl";
import { useEffect, useState } from "react";
import { hazeOf, HORIZON_PITCH, maxPitchAt, skyFor } from "@/lib/map/horizon";
import { drawnInView, rainInView, weatherLayers } from "@/lib/map/weather-in-view";
import { mapAlive, useMapContext } from "../map-view";

/** How often weather in the picture is looked for. */
const MOVING_MS = 250;
const RESTING_MS = 1000;
/** So many new pictures of rain are looked at each time while it moves: each makes the graphics chip wait. */
const MOVING_READS = 2;

/**
 * The tilt down to the horizon and the haze there (lib/map/horizon). Mounted while the map can tilt. The haze lies over
 * all that's on the ground, so there is none while rain, a warning or a report is in view: it would darken the far rain
 * to another level's color.
 */
export function HorizonLayer() {
  const { map, basemap, dark, satellite } = useMapContext();
  /** As long as nobody has looked, there is some. */
  const [weather, setWeather] = useState(true);
  useEffect(() => {
    if (!mapAlive(map)) return;
    map.setMaxPitch(HORIZON_PITCH);
    map.setTransformCameraUpdate(({ zoom, pitch }) => (pitch > maxPitchAt(zoom) ? { pitch: maxPitchAt(zoom) } : {}));
    // Laid flat again (components/map/basemap-style), the map locks its tilt itself.
    return () => void (mapAlive(map) && map.setTransformCameraUpdate(null));
  }, [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    let last = 0;
    const look = () => {
      last = performance.now();
      // Under 60 degrees there is no haze, and the buildings look for themselves.
      if (map.getPitch() < 60) return setWeather(true);
      const layers = weatherLayers(map.getLayersOrder().map((id) => ({ id, type: (map.getLayer(id)?.type ?? "") as string, source: map.getLayer(id)?.source })), basemap);
      const moves = map.isMoving();
      const some = drawnInView(map, layers) || rainInView(map, layers, moves ? MOVING_READS : Infinity) !== "none";
      // Haze only comes back once the map rests.
      if (some || !moves) setWeather(some);
    };
    const drawn = () => {
      if (performance.now() - last >= (map.isMoving() ? MOVING_MS : RESTING_MS)) look();
    };
    map.on("render", drawn);
    map.on("idle", look);
    if (map.loaded()) look();
    return () => {
      map.off("render", drawn);
      map.off("idle", look);
    };
  }, [map, basemap]);

  useEffect(() => {
    if (mapAlive(map)) map.setSky(skyFor({ dark, satellite }, !weather) as SkySpecification);
  }, [map, dark, satellite, weather]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const behind = map.getContainer().style;
    const before = behind.backgroundColor;
    behind.backgroundColor = hazeOf({ dark, satellite });
    return () => void (behind.backgroundColor = before);
  }, [map, dark, satellite]);
  return null;
}
