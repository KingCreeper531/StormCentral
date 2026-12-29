"use client";

import type { AddLayerObject, FilterSpecification, Map as MlMap } from "maplibre-gl";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { BUILDINGS_3D_ID, buildings3dBefore, buildings3dFilter, buildings3dLayer, buildings3dLight, buildings3dPaint, castsShadows, liesOnStreet, type HouseColors } from "@/lib/map/buildings-3d";
import { SLOTS } from "@/lib/map/dress";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { LIT_FROM, LIT_ROOFS, LIT_WALLS, litLayers, windowPictures } from "@/lib/map/lit-windows";
import { mapSun } from "@/lib/map/sun";
import { weatherInView, weatherLayers } from "@/lib/map/weather-in-view";
import { HOUSES_SOURCE } from "@/lib/own-map/style";
import { untilThere } from "@/lib/until-there";
import { useAppStore } from "@/store/app-store";
import { standsAlone, useStorm3d } from "@/store/storm-3d-store";
import { useLoopMaybe } from "../../radar/loop-context";
import { later } from "../../ui/later";
import { mapAlive, useMapContext } from "../map-context";
import { loadOwnMap } from "../own-map-code";

const CityShadowsLayer = later(untilThere(() => import("./city-shadows-layer").then((m) => m.CityShadowsLayer)));

/** Around a map whose buildings have colors of their own. */
export const OwnHouseColors = createContext<HouseColors | null>(null);
/** How often weather in the picture is looked for. */
const MOVING_MS = 250;
const RESTING_MS = 1000;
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
function place(map: MlMap, terrain: boolean, weather: boolean, over: boolean, own: boolean, was: Map<string, string | undefined>) {
  const layers = layersOf(map);
  const buildings = layers.findIndex((l) => l.id === BUILDINGS_3D_ID);
  if (buildings < 0) return;
  const before = buildings3dBefore(layers, terrain, weather, over);
  if (layers[buildings + 1]?.id !== before) map.moveLayer(BUILDINGS_3D_ID, before);
  // On terrain no name is moved: its ground has an order of its own.
  const under = terrain || weather || own ? [] : layers.filter(liesOnStreet).map((l) => l.id);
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

/** Tells whether the loop plays. A part of its own: the loop changes with every picture, and the buildings needn't be gone through for each. */
function LoopPlays({ tell }: { tell: (plays: boolean) => void }) {
  const loop = useLoopMaybe()?.loop;
  // A map without one has no pictures but those that are seen, or a bar of its own.
  const plays = !loop || loop.playing;
  useEffect(() => tell(plays), [plays, tell]);
  return null;
}

/** The buildings standing up (lib/map/buildings-3d). Mounted while they're on; they need no tiles the flat ones haven't loaded. `shadows`: they're wanted too. */
export function Buildings3dLayer({ terrain, shadows }: { terrain: boolean; shadows: boolean }) {
  const { map, baseLayers, basemap, dark, satellite } = useMapContext();
  /** Buildings that say something by their color: no weather is on that map, and neither the sun nor lit windows change them. */
  const own = useContext(OwnHouseColors);
  /** Under a storm in 3D the flat radar is only a pale ground, with the storm's shadow on it: there they stand on that, and it isn't laid over them. */
  const storm = useStorm3d((s) => s.map === map && standsAlone(s));
  const over = !!own || storm;
  const [measured, setLevel] = useState<FrameLevel>("full");
  // Where they are what one came to see, all of them stand, also on a slow phone: that map has nothing else to draw.
  const level = own ? "full" : measured;
  /** On terrain there is, as long as nobody has looked: solid buildings would hide it. */
  const [found, setWeather] = useState(terrain);
  const weather = found && !storm;
  /** Rain, a warning or a report in the picture: no light stands beside its color, where it could be taken for a storm's core. */
  const [warned, setWarned] = useState(true);
  const [night, setNight] = useState(false);
  const [plays, setPlays] = useState(true);
  const lit = !own && night && dark && !satellite && !warned && !weather && level === "full";
  const cast = shadows && !own && castsShadows({ dark, satellite, terrain, weather: found, level }, warned);
  /** Something is there that has to go when rain comes. */
  const shy = lit || cast;
  const shyNow = useRef(shy);
  const look = useRef({ dark, satellite, terrain, weather, level, own, over });
  const moved = useRef(new Map<string, string | undefined>());
  useEffect(() => {
    look.current = { dark, satellite, terrain, weather, level, own, over };
    shyNow.current = shy;
  });
  useEffect(() => (map ? frameBudget(map).join(BUILDINGS_3D_ID, setLevel) : undefined), [map]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const layer = buildings3dLayer(baseLayers, look.current);
    if (!layer || map.getLayer(BUILDINGS_3D_ID) || !map.getSource(layer.source as string)) return;
    const was = (moved.current = new Map());
    map.addLayer(layer as unknown as AddLayerObject, buildings3dBefore(layersOf(map), look.current.terrain, look.current.weather, look.current.over));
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
    const look = () => mapAlive(map) && place(map, terrain, weather, over, !!own, moved.current);
    look();
    map.on("styledata", look);
    return () => void map.off("styledata", look);
  }, [map, baseLayers, terrain, weather, over, own]);

  // On terrain rain and warnings have to show through at once, and lit windows go out for them: so they're looked for while
  // the map moves too. It only goes back to solid when it rests.
  useEffect(() => {
    if (!mapAlive(map) || own) return;
    let last = 0;
    const layers = () => weatherLayers(layersOf(map), basemap);
    const look = () => {
      last = performance.now();
      const moves = map.isMoving();
      const found = weatherInView(map, layers(), terrain, moves, plays);
      // While it moves it only goes to glass, and back to solid when it rests.
      if (!moves || found.any) setWarned(found.any);
      if (!moves || (terrain && found.weather)) setWeather(found.weather);
    };
    const drawn = () => {
      const moves = map.isMoving();
      if (performance.now() - last >= (moves ? MOVING_MS : RESTING_MS) && (!moves || terrain || shyNow.current)) look();
    };
    map.on("render", drawn);
    map.on("idle", look);
    if (map.loaded()) look();
    return () => {
      map.off("render", drawn);
      map.off("idle", look);
    };
  }, [map, basemap, terrain, own, plays]);

  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(BUILDINGS_3D_ID)) return;
    for (const [prop, value] of Object.entries(buildings3dPaint({ dark, satellite, terrain, weather, own }, level))) map.setPaintProperty(BUILDINGS_3D_ID, prop as "fill-extrusion-color", value as never);
    map.setFilter(BUILDINGS_3D_ID, buildings3dFilter(level, satellite, lit) as FilterSpecification);
  }, [map, baseLayers, dark, satellite, terrain, weather, own, level, lit]);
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
    if (!mapAlive(map) || own) return;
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
  }, [map, dark, satellite, terrain, weather, own, archived]);
  return (
    <>
      <LoopPlays tell={setPlays} />
      {cast && <CityShadowsLayer at={archived} />}
    </>
  );
}
