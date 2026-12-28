"use client";

import type { Map as MlMap, SkySpecification } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { trueBounds } from "@/lib/map/ground-in-view";
import { skyFor, stands } from "@/lib/map/stands";
import { MAX_PITCH, START_PITCH, type MapStyle } from "@/lib/map/style";
import { mapAlive, useMapContext } from "../map-context";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const tiltUp = (map: MlMap) => void map.easeTo({ pitch: START_PITCH, duration: reduced() ? 0 : 900 });
/** Maps on their way back to flat. */
const flattening = new WeakSet<MlMap>();

/**
 * The map tilts and turns (right-drag, two fingers, Shift with the arrow keys) while something is in 3D: mounted for that
 * long. The page has the button that lays it flat again (hooks/use-map-tilt).
 */
export function TiltLayer({ style }: { style: MapStyle }) {
  const { map, dark } = useMapContext();
  const latest = useRef(style);
  useEffect(() => {
    latest.current = style;
  });
  useEffect(() => {
    if (!mapAlive(map)) return;
    // A map made while 3D is on already has the tilt it should have, also a flat one (map-view.tsx).
    const locked = map.getMaxPitch() === 0;
    // A storm in 3D has it higher already, and this comes later than it.
    map.setMaxPitch(Math.max(MAX_PITCH, map.getMaxPitch()));
    map.dragRotate.enable();
    map.touchPitch.enable();
    map.keyboard.enableRotation();
    map.touchZoomRotate.enableRotation();
    // Switched on again before it was flat: up again too.
    const again = flattening.delete(map);
    if ((locked || again) && stands(latest.current, map.getZoom())) tiltUp(map);
    return () => {
      if (!mapAlive(map)) return;
      map.dragRotate.disable();
      map.touchPitch.disable();
      map.keyboard.disableRotation();
      map.touchZoomRotate.disableRotation();
      // Back to flat and north up; tilting stays locked once it's there.
      flattening.add(map);
      map.easeTo({ pitch: 0, bearing: 0, duration: reduced() ? 0 : 600 });
      const flat = () => {
        flattening.delete(map);
        if (!mapAlive(map) || map.dragRotate.isEnabled()) return;
        // Another move can cut this one short: then the rest at once, as nothing else would turn a flat map back.
        if (map.getBearing()) map.setBearing(0);
        map.setMaxPitch(0);
      };
      // Without a movement it's there already, and nothing would say so.
      if (map.isMoving()) map.once("moveend", flat);
      else flat();
    };
  }, [map]);
  // Also for a storm in 3D, which is looked at from lower down (radar/storm-3d).
  useEffect(() => (mapAlive(map) ? trueBounds(map) : undefined), [map]);
  // Mountains come to a map that could tilt already, for its buildings, and lies flat far out.
  const { terrain3d } = style;
  const had = useRef(terrain3d);
  useEffect(() => {
    const before = had.current;
    had.current = terrain3d;
    if (terrain3d && !before && mapAlive(map) && map.getPitch() < 5) tiltUp(map);
  }, [map, terrain3d]);
  useEffect(() => {
    if (mapAlive(map)) map.setSky(skyFor(dark) as SkySpecification);
  }, [map, dark]);
  return null;
}
