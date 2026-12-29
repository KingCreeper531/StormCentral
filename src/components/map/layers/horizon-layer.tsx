"use client";

import type { SkySpecification } from "maplibre-gl";
import { useEffect, useState } from "react";
import { hazeOf, horizonSky } from "@/lib/map/horizon";
import { weatherInView, weatherLayers } from "@/lib/map/weather-in-view";
import { mapAlive, useMapContext } from "../map-context";

/** How often weather in the picture is looked for. */
const MOVING_MS = 250;
const RESTING_MS = 1000;

/**
 * The haze at the horizon (lib/map/horizon), mounted while the map tilts down to it (./tilt-layer). It lies over all
 * that's on the ground, so there is none while rain, a warning or a report is in view: it would darken the far rain to
 * another level's color.
 */
export function HorizonLayer() {
  const { map, basemap, dark, satellite } = useMapContext();
  /** As long as nobody has looked, there is some. */
  const [weather, setWeather] = useState(true);
  useEffect(() => {
    if (!mapAlive(map)) return;
    let last = 0;
    const look = () => {
      last = performance.now();
      // Under 60 degrees there is no haze, and the buildings look for themselves.
      if (map.getPitch() < 60) return setWeather(true);
      const layers = weatherLayers(map.getLayersOrder().map((id) => ({ id, type: (map.getLayer(id)?.type ?? "") as string, source: map.getLayer(id)?.source })), basemap);
      const moves = map.isMoving();
      // Not the radar's stray dots: far out there is one on nearly every day.
      const { weather: any } = weatherInView(map, layers, true, moves);
      // Haze only comes back once the map rests.
      if (any || !moves) setWeather(any);
    };
    const drawn = () => {
      if (performance.now() - last >= (map.isMoving() ? MOVING_MS : RESTING_MS)) look();
    };
    map.on("render", drawn);
    map.on("idle", look);
    // A loop that plays never lets the map go idle, and a jump may have brought its rain into view.
    map.on("moveend", look);
    if (map.loaded()) look();
    return () => {
      map.off("render", drawn);
      map.off("idle", look);
      map.off("moveend", look);
    };
  }, [map, basemap]);

  useEffect(() => {
    if (mapAlive(map)) map.setSky(horizonSky({ dark, satellite }, !weather) as SkySpecification);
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
