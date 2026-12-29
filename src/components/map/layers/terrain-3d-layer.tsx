"use client";

import { getMaxParallelImageRequests, setMaxParallelImageRequests, type AddLayerObject, type Map as MlMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { frameBudget } from "@/lib/map/frame-budget";
import { groundDetail, groundHeight, groundQuality, groundSteps, thisDevice } from "@/lib/map/ground-detail";
import { groundOrder, homeOrder, moves, type Lying } from "@/lib/map/ground-order";
import { DEM_3D } from "@/lib/map/ground-source";
import { TERRAIN_SOURCE } from "@/lib/map/style";
import { overRelief, reliefPaint } from "@/lib/map/relief";
import { useLoopMaybe } from "../../radar/loop-context";
import { DEM_SHADE, elevationSource, HILLSHADE } from "../elevation-protocol";
import { mapAlive, useMapContext } from "../map-context";
import { heightGlides, setGroundHeight, setGroundMesh, setGroundQuality } from "./terrain-tuning";
import { WARNINGS_SRC } from "./warnings-style";

/**
 * Shading has a source of its own, as it wants its tiles a zoom or two finer than what the ground is bent by; both share
 * what this page has loaded (lib/map/elevation-tiles). Still coarser tiles here would save a few of them, and cost more
 * than twice the graphics memory, as the ground's pictures get larger with them.
 */
const RELIEF = "terrain-relief";
/** Where warnings are drawn from: the map's own, and broadcast mode's picture. */
const WARNED = [WARNINGS_SRC, "air-areas"];

const layersOf = (map: MlMap): Lying[] => map.getLayersOrder().map((id) => ({ id, type: map.getLayer(id)?.type ?? "" }));
const warned = (map: MlMap) => WARNED.some((id) => map.getSource(id) && map.querySourceFeatures(id).length > 0);

/** Keeps everything flat together under the names (lib/map/ground-order), so that the ground is painted once. */
function layTogether(map: MlMap): () => void {
  let home: Lying[] = [];
  let done = "";
  const move = (wanted: readonly Lying[]) => {
    for (const { id, before } of moves(layersOf(map), wanted)) map.moveLayer(id, before);
  };
  const look = () => {
    if (!mapAlive(map)) return;
    const now = layersOf(map);
    const all = `${warned(map)} ${now.map((l) => l.id).join()}`;
    if (all === done) return;
    home = homeOrder(home, now);
    move(groundOrder(home, all.startsWith("true")));
    done = `${all.split(" ", 1)[0]} ${map.getLayersOrder().join()}`;
  };
  const came = (e: { sourceId?: string }) => e.sourceId && WARNED.includes(e.sourceId) && look();
  look();
  map.on("styledata", look);
  map.on("moveend", look);
  map.on("sourcedata", came);
  return () => {
    map.off("styledata", look);
    map.off("moveend", look);
    map.off("sourcedata", came);
    if (mapAlive(map)) move(homeOrder(home, layersOf(map)));
  };
}

/** A map this long at rest gets the finer ground: painting it all anew mustn't fall into the next movement. */
const QUIET_MS = 800;

/** Calls `f` once the map has been at rest for `quiet`. Gives back how to call it off. */
function atRest(map: MlMap, quiet: number, f: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!mapAlive(map) || map.isMoving()) return;
      stop();
      f();
    }, quiet);
  };
  const stop = () => {
    clearTimeout(timer);
    map.off("moveend", wait);
  };
  map.on("moveend", wait);
  wait();
  return stop;
}

/**
 * MapLibre lets 16 pictures load at a time and keeps the others back: the shading's tiles took all the places, and the
 * horizon of the ground, without which it doesn't rise, came last. In which order they go is known better in lib/map/ground-first.
 */
const PICTURES = 64;
/** How many maps are in 3D (Pro has several), and what the limit was before the first. */
let grounds = 0;
let usual = 0;
function morePictures(): () => void {
  if (!grounds++) setMaxParallelImageRequests(Math.max(PICTURES, (usual = getMaxParallelImageRequests())));
  return () => {
    if (!--grounds) setMaxParallelImageRequests(usual);
  };
}

/** Longer than this nobody waits for the ground: what's there of it is shown. */
const WAIT_MS = 10_000;
const GLIDE_MS = 700;

/** A source just added, and whether each tile it asked for has had heights once: coarse ones do. "Loaded" says something else: tiles are asked for again as soon as their fine heights are here (lib/map/ground-first), so for many seconds some always aren't. */
function heightsOf(map: MlMap, source: string): { there: () => boolean; stop: () => void } {
  const [missing, had] = [new Set<string>(), new Set<string>()];
  type Event = { sourceId?: string; tile?: { tileID: { key: string } } };
  const asked = ({ sourceId, tile }: Event) => void (sourceId === source && tile && !had.has(tile.tileID.key) && missing.add(tile.tileID.key));
  const over = ({ sourceId, tile }: Event) => {
    if (sourceId !== source || !tile) return;
    had.add(tile.tileID.key);
    missing.delete(tile.tileID.key);
  };
  const gone = ({ sourceId, tile }: Event) => void (sourceId === source && tile && missing.delete(tile.tileID.key));
  const all = [["dataloading", asked], ["data", over], ["dataabort", gone], ["error", gone]] as const;
  for (const [type, hear] of all) map.on(type, hear as never);
  return { there: () => had.size > 0 && !missing.size, stop: () => all.forEach(([type, hear]) => map.off(type, hear as never)) };
}

/** Calls `f` once each of these sources has had all tiles the view needs, and the ground its heights. Gives back how to call it off. */
function whenLoaded(map: MlMap, sources: readonly string[], ground: string, f: () => void): () => void {
  const late = performance.now() + WAIT_MS;
  const heights = heightsOf(map, ground);
  let drawn = 0;
  const had = new Set<string>();
  const look = () => {
    if (!mapAlive(map)) return stop();
    // Before the next picture they don't know yet what they need, and say they have it all.
    if (++drawn > 2) for (const id of sources) if (!map.getSource(id) || map.isSourceLoaded(id)) had.add(id);
    const there = sources.every((id) => had.has(id)) && heights.there();
    if (!there && performance.now() < late) return void (drawn < 3 && map.triggerRepaint());
    stop();
    f();
  };
  const timer = setTimeout(look, WAIT_MS + 50);
  const stop = () => {
    clearTimeout(timer);
    heights.stop();
    map.off("render", look);
  };
  map.on("render", look);
  map.triggerRepaint();
  return stop;
}

/**
 * The ground in 3D. Mounted while it's on. It's there from the start, flat, so the map is the tilted one it was, and
 * rises once the land and the heights of this view are there: until then mountains without a map stood there, black on
 * dark. Without any ground MapLibre would ask for tiles as fine as the nearest ones out to the horizon.
 */
export function Terrain3dLayer({ exaggeration, relief, onGround }: { exaggeration: number; /** The ground has colors of its own (lib/map/relief). */ relief: boolean; /** The ground is there. A stable function. */ onGround: (there: true) => void }) {
  const { map, baseLayers } = useMapContext();
  // Each scan of a playing loop paints the ground anew.
  const playing = !!useLoopMaybe()?.loop.playing;
  const [finest] = useState(() => groundQuality(thisDevice()));
  const [given, setGiven] = useState(0);
  const { quality, mesh } = groundDetail(finest, given, playing);
  const latest = useRef({ exaggeration, quality, mesh });
  /** Brings the ground to the height it should have here, once the map rests. */
  const settle = useRef(() => {});
  useEffect(() => {
    latest.current = { exaggeration, quality, mesh };
  });
  useEffect(() => {
    if (!mapAlive(map)) return;
    // Switched on over a map that is there, the mountains don't wait for the streets at its new horizon.
    const drawn = (id: string) => map.getSource(id) && map.isSourceLoaded(id) && baseLayers.some((l) => l.source === id && l["source-layer"] && map.querySourceFeatures(id, { sourceLayer: l["source-layer"] }).length > 0);
    const land = [...new Set(baseLayers.flatMap((l) => l.source ?? []))].filter((id) => !drawn(id));
    let frame = 0;
    let waiting = () => {};
    const glide = () => {
      const from = map.getTerrain()?.exaggeration ?? 0;
      const to = groundHeight(latest.current.exaggeration, map.getZoom());
      const start = performance.now();
      const atOnce = !heightGlides(map) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const step = () => {
        if (!mapAlive(map) || !map.getTerrain()) return;
        // Somebody moves it: the rest comes when it's still again (terrain-tuning).
        if (map.isMoving()) return settle.current();
        const t = atOnce ? 1 : Math.min(1, (performance.now() - start) / GLIDE_MS);
        setGroundHeight(map, t < 1 ? from + (to - from) * (1 - (1 - t) ** 3) : to);
        if (t < 1) frame = requestAnimationFrame(step);
        // Set anew, it's as fine as MapLibre has it.
        else {
          setGroundQuality(map, latest.current.quality);
          setGroundMesh(map, latest.current.mesh);
        }
      };
      if (from !== to) step();
    };
    // MapLibre keeps the ground as pictures. It paints them anew when a value is set but not while the value
    // fades, so they would stay as they were when the fade began: another radar scan, or the old colors.
    const fading = () => {
      if (map.style.hasTransitions()) map.terrain?.tileManager.releaseAllRTT();
    };
    const fewerPictures = morePictures();
    // On a phone finer heights than these only make the shape come later. The shading may use finer ones.
    map.addSource(DEM_3D, { ...elevationSource(map, DEM_3D), ...(thisDevice().touch && { maxzoom: TERRAIN_SOURCE.maxzoom }) });
    const apart = layTogether(map);
    map.setTerrain({ source: DEM_3D, exaggeration: 0 });
    setGroundQuality(map, latest.current.quality);
    setGroundMesh(map, latest.current.mesh);
    onGround(true);
    map.on("render", fading);
    const zoomed = () => settle.current();
    map.on("zoomend", zoomed);
    waiting = whenLoaded(map, land, DEM_3D, () => {
      settle.current = () => {
        cancelAnimationFrame(frame);
        waiting();
        waiting = atRest(map, 0, glide);
      };
      settle.current();
    });
    return () => {
      settle.current = () => {};
      cancelAnimationFrame(frame);
      waiting();
      fewerPictures();
      map.off("render", fading);
      map.off("zoomend", zoomed);
      apart();
      if (!mapAlive(map)) return;
      if (map.getTerrain()) map.setTerrain(null);
      if (map.getSource(DEM_3D)) map.removeSource(DEM_3D);
    };
  }, [map, baseLayers, onGround]);
  useEffect(() => settle.current(), [exaggeration]);
  // Under the shading, from the same tiles; that may come a moment later.
  useEffect(() => {
    if (!mapAlive(map) || !relief) return;
    const add = () => {
      if (mapAlive(map) && map.getLayer(HILLSHADE) && !map.getLayer(RELIEF)) map.addLayer({ id: RELIEF, type: "color-relief", source: DEM_SHADE, paint: reliefPaint() } as AddLayerObject, overRelief(map, HILLSHADE));
    };
    add();
    map.on("styledata", add);
    return () => {
      map.off("styledata", add);
      if (mapAlive(map) && map.getLayer(RELIEF)) map.removeLayer(RELIEF);
    };
  }, [map, relief]);
  useEffect(() => (map ? frameBudget(map).giveFirst(DEM_3D, groundSteps(finest), setGiven) : undefined), [map, finest]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    return atRest(map, playing ? 0 : QUIET_MS, () => {
      setGroundQuality(map, quality);
      setGroundMesh(map, mesh);
    });
  }, [map, playing, quality, mesh]);
  return null;
}
