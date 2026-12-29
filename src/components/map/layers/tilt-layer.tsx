"use client";

import type { Map as MlMap, SkySpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { maxPitchAt } from "@/lib/map/horizon";
import { fewerFarTiles } from "@/lib/map/far-tiles";
import { groundBox, trueBounds } from "@/lib/map/ground-in-view";
import { skyFor, stands } from "@/lib/map/stands";
import { HORIZON_PITCH, MAX_PITCH, START_PITCH, type MapStyle } from "@/lib/map/style";
import { untilThere } from "@/lib/until-there";
import { useStorm3d } from "@/store/storm-3d-store";
import { later } from "../../ui/later";
import { mapAlive, useMapContext } from "../map-context";
import { drawOutlines } from "./ground-outline-layer";
import { tapsInLowView } from "./low-view";
import { skyline } from "./use-layer-click";

const HorizonLayer = later(untilThere(() => import("./horizon-layer").then((m) => m.HorizonLayer)));

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const tiltUp = (map: MlMap) => void map.easeTo({ pitch: START_PITCH, duration: reduced() ? 0 : 900 });
/** Maps on their way back to flat. */
const flattening = new WeakSet<MlMap>();

/**
 * The map tilts and turns (right-drag, two fingers, Shift with the arrow keys) while something is in 3D: mounted for that
 * long. The page has the button that lays it flat again (hooks/use-map-tilt). `horizon`: with a mouse and without 3D
 * terrain, down to the horizon. Tilted that far, a phone would load 3 to 69 % more, the most on terrain.
 */
export function TiltLayer({ style, horizon }: { style: MapStyle; horizon: boolean }) {
  const { map, dark } = useMapContext();
  const [mouse] = useState(() => !window.matchMedia("(pointer: coarse)").matches);
  const far = horizon && mouse && !style.terrain3d;
  const latest = useRef(style);
  useEffect(() => {
    latest.current = style;
  });
  useEffect(() => {
    if (!mapAlive(map)) return;
    // A map made while 3D is on already has the tilt it should have, also a flat one (map-view.tsx).
    const locked = map.getMaxPitch() === 0;
    // One made at the horizon stays there, and for a storm in 3D it's higher already.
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
  // Down to the horizon.
  useEffect(() => {
    if (!mapAlive(map)) return;
    // A new map is open that far until this is known, for the view it comes back to. A storm in 3D that is just opened takes the view from here.
    if (!far) return void (!useStorm3d.getState().cell && map.getMaxPitch() === HORIZON_PITCH && map.setMaxPitch(MAX_PITCH));
    map.setMaxPitch(HORIZON_PITCH);
    map.setTransformCameraUpdate(({ zoom, pitch }) => (pitch > maxPitchAt(zoom) ? { pitch: maxPitchAt(zoom) } : {}));
    tapsInLowView(map);
    const allTiles = fewerFarTiles(map);
    return () => {
      if (!mapAlive(map)) return;
      map.setTransformCameraUpdate(null);
      allTiles();
    };
    // `horizon` also says that a storm in 3D has gone: 3D terrain may have been switched on meanwhile.
  }, [map, far, horizon]);
  // A storm in 3D has the warnings' lines over it by itself (./warnings-over-storm).
  const storm = useStorm3d((s) => s.map === map);
  useEffect(() => {
    if (!mapAlive(map) || storm) return;
    const noOutlines = drawOutlines(map);
    return () => void (mapAlive(map) && noOutlines());
  }, [map, storm]);
  // Also for a storm in 3D, which is looked at from lower down (radar/storm-3d).
  useEffect(() => {
    if (!mapAlive(map)) return;
    const back = trueBounds(map);
    skyline.set(map, () => groundBox(map)[0][1]);
    return () => {
      back();
      skyline.delete(map);
    };
  }, [map]);
  // Mountains come to a map that could tilt already, for its buildings, and lies flat far out.
  const { terrain3d } = style;
  const had = useRef(terrain3d);
  useEffect(() => {
    const before = had.current;
    had.current = terrain3d;
    if (terrain3d && !before && mapAlive(map) && map.getPitch() < 5) tiltUp(map);
  }, [map, terrain3d]);
  useEffect(() => {
    if (mapAlive(map) && !far) map.setSky(skyFor(dark) as SkySpecification);
  }, [map, dark, far]);
  return far ? <HorizonLayer /> : null;
}
