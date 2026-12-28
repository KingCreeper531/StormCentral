"use client";

import type { AddLayerObject, FilterSpecification, Map as MlMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { BUILDINGS_3D_ID, buildings3dBefore, buildings3dFilter, buildings3dLayer, buildings3dLight, buildings3dPaint, liesOnStreet } from "@/lib/map/buildings-3d";
import { SLOTS } from "@/lib/map/dress";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { LIT_FROM, LIT_ROOFS, LIT_WALLS, litLayers, windowPictures } from "@/lib/map/lit-windows";
import { mapSun } from "@/lib/map/sun";
import { drawnInView, rainInView, weatherLayers } from "@/lib/map/weather-in-view";
import { HOUSES_SOURCE } from "@/lib/own-map/style";
import { useAppStore } from "@/store/app-store";
import { mapAlive, useMapContext } from "../map-view";
import { loadOwnMap } from "../own-map-code";

/** How often weather in the picture is looked for. */
const MOVING_MS = 250;
const RESTING_MS = 1000;
/** So many new pictures of rain are looked at each time while it moves: each makes the graphics chip wait. */
const MOVING_READS = 2;
/** The sun goes on: a degree in four minutes. */
const SUN_MS = 5 * 60_000;

const layersOf = (map: MlMap) =>
  map.getLayersOrder().map((id) => {
    const l = map.getLayer(id);
    return { id, type: (l?.type ?? "") as string, source: l?.source, sourceLayer: l?.sourceLayer };
  });

/**
 * Puts the buildings where they belong now, and right under them what lies on the streets. Does nothing when all is
 * there. `was`: the layer each came before, to go back to, from the ground up.
 */
function place(map: MlMap, terrain: boolean, weather: boolean, was: Map<string, string | undefined>) {
  const layers = layersOf(map);
  const buildings = layers.findIndex((l) => l.id === BUILDINGS_3D_ID);
  if (buildings < 0) return;
  const before = buildings3dBefore(layers, terrain, weather);
  if (layers[buildings + 1]?.id !== before) map.moveLayer(BUILDINGS_3D_ID, before);
  // On terrain no name is moved: its ground has an order of its own.
  const under = terrain || weather ? [] : layers.filter(liesOnStreet).map((l) => l.id);
  for (const id of [...was.keys()]) if (!under.includes(id)) putBack(map, id, was);
  let order = map.getLayersOrder();
  // The walls and roofs of the lit ones stay right under the rest.
  const here = order.indexOf(BUILDINGS_3D_ID);
  if (map.getLayer(LIT_ROOFS) && (order[here - 1] !== LIT_ROOFS || order[here - 2] !== LIT_WALLS)) {
    for (const id of [LIT_WALLS, LIT_ROOFS]) map.moveLayer(id, BUILDINGS_3D_ID);
    order = map.getLayersOrder();
  }
  const lowest = map.getLayer(LIT_WALLS) ? LIT_WALLS : BUILDINGS_3D_ID;
  const top = order.indexOf(lowest);
  for (const id of under) {
    const at = order.indexOf(id);
    if (at < top) continue;
    if (!was.has(id)) was.set(id, order.slice(at + 1).find((x) => !under.includes(x)));
    map.moveLayer(id, lowest);
  }
}
function putBack(map: MlMap, id: string, was: Map<string, string | undefined>) {
  const before = was.get(id);
  was.delete(id);
  if (map.getLayer(id)) map.moveLayer(id, before && map.getLayer(before) ? before : id.startsWith("street-") ? SLOTS.streets : undefined);
}

/** The buildings standing up (lib/map/buildings-3d). Mounted while they're on; they need no tiles the flat ones haven't loaded. */
export function Buildings3dLayer({ terrain }: { terrain: boolean }) {
  const { map, baseLayers, basemap, dark, satellite } = useMapContext();
  const [level, setLevel] = useState<FrameLevel>("full");
  /** On terrain there is, as long as nobody has looked: solid buildings would hide it. */
  const [weather, setWeather] = useState(terrain);
  /** Rain, a warning or a report in the picture: no light stands beside its color, where it could be taken for a storm's core. */
  const [warned, setWarned] = useState(true);
  const [night, setNight] = useState(false);
  const lit = night && dark && !satellite && !warned && !weather && level === "full";
  const litNow = useRef(lit);
  const look = useRef({ dark, satellite, terrain, weather, level });
  const moved = useRef(new Map<string, string | undefined>());
  useEffect(() => {
    look.current = { dark, satellite, terrain, weather, level };
    litNow.current = lit;
  });
  useEffect(() => (map ? frameBudget(map).join(BUILDINGS_3D_ID, setLevel) : undefined), [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || map.getLayer(BUILDINGS_3D_ID) || !map.getSource(layer.source as string)) return;
    const was = (moved.current = new Map());
    map.addLayer(layer as unknown as AddLayerObject, buildings3dBefore(layersOf(map), look.current.terrain, look.current.weather));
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
      if (!mapAlive(map)) return;
      for (const id of [...was.keys()]) putBack(map, id, was);
      for (const id of [LIT_WALLS, LIT_ROOFS, BUILDINGS_3D_ID]) if (map.getLayer(id)) map.removeLayer(id);
    };
  }, [map, baseLayers]);

  // Layers that come later (a storm's path one taps, a measured way, streets switched on) have to find their place too.
  useEffect(() => {
    if (!mapAlive(map)) return;
    const look = () => mapAlive(map) && place(map, terrain, weather, moved.current);
    look();
    map.on("styledata", look);
    return () => void map.off("styledata", look);
  }, [map, baseLayers, terrain, weather]);

  // On terrain rain and warnings have to show through at once, and lit windows go out for them: so they're looked for while
  // the map moves too. It only goes back to solid when it rests.
  useEffect(() => {
    if (!mapAlive(map)) return;
    let last = 0;
    const layers = () => weatherLayers(layersOf(map), basemap);
    const look = () => {
      last = performance.now();
      const all = layers();
      if (map.isMoving()) {
        if (!drawnInView(map, all) && rainInView(map, all, MOVING_READS) === "none") return;
        setWarned(true);
        if (terrain) setWeather(true);
      } else {
        const rain = rainInView(map, all);
        const drawn = drawnInView(map, all);
        setWarned(drawn || rain !== "none");
        setWeather(terrain ? rain !== "none" || drawn : rain === "over");
      }
    };
    const drawn = () => {
      const moves = map.isMoving();
      if (performance.now() - last >= (moves ? MOVING_MS : RESTING_MS) && (!moves || terrain || litNow.current)) look();
    };
    map.on("render", drawn);
    map.on("idle", look);
    if (map.loaded()) look();
    return () => {
      map.off("render", drawn);
      map.off("idle", look);
    };
  }, [map, basemap, terrain]);

  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    for (const [prop, value] of Object.entries(buildings3dPaint({ dark, satellite, terrain, weather }, level))) map.setPaintProperty(BUILDINGS_3D_ID, prop as "fill-extrusion-color", value as never);
    map.setFilter(BUILDINGS_3D_ID, buildings3dFilter(level, satellite, lit) as FilterSpecification);
  }, [map, baseLayers, dark, satellite, terrain, weather, level, lit]);
  useEffect(() => {
    if (!mapAlive(map) || !lit) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || !map.getLayer(BUILDINGS_3D_ID)) return;
    for (const { id, ...picture } of windowPictures()) if (!map.hasImage(id)) map.addImage(id, picture);
    for (const l of litLayers(layer as unknown as Parameters<typeof litLayers>[0])) map.addLayer(l as unknown as AddLayerObject, BUILDINGS_3D_ID);
    return () => {
      if (mapAlive(map)) for (const id of [LIT_WALLS, LIT_ROOFS]) if (map.getLayer(id)) map.removeLayer(id);
    };
  }, [map, baseLayers, lit]);

  // The sun of the time on the map: that of a storm in the archive stood where it stood then.
  const archived = useAppStore((s) => s.archiveAt);
  useEffect(() => {
    if (!mapAlive(map)) return;
    let shown = "";
    const shine = () => {
      const { lat, lng } = map.getCenter();
      const sun = mapSun(new Date(archived ?? Date.now()), lat, lng);
      setNight(sun.day < LIT_FROM);
      const light = buildings3dLight({ dark, satellite, terrain, weather }, sun);
      const now = JSON.stringify({ ...light, position: light.position.map((v) => Math.round(v * 10)) });
      if (now === shown) return;
      shown = now;
      map.setLight(light);
    };
    shine();
    map.on("moveend", shine);
    const timer = setInterval(shine, SUN_MS);
    return () => {
      map.off("moveend", shine);
      clearInterval(timer);
    };
  }, [map, dark, satellite, terrain, weather, archived]);
  return null;
}
