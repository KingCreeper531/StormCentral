"use client";

import type { AddLayerObject, FilterSpecification, GeoJSONSourceSpecification, Map as MlMap, SkySpecification } from "maplibre-gl";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef } from "react";
import {
  basemapOps,
  countyLineColor,
  countyLineWidth,
  DEFAULT_MAP_STYLE,
  earlyStreetNames,
  hazeOf,
  insertionPoints,
  isPlain,
  MAX_PITCH,
  maxPitchAt,
  placeNamesOfOurOwn,
  skyFor,
  START_PITCH,
  tilts,
  type MapStyle,
} from "@/lib/map/style";
import { groundOf, hillshadePaint } from "@/lib/map/shading";
import { useMapStyleStore } from "@/store/map-style-store";
import { elevationSource } from "./elevation-protocol";
import { mapAlive, SLOTS, useMapContext } from "./map-view";

// Its code comes with the switch.
const Buildings3dLayer = dynamic(() => import("./layers/buildings-3d-layer").then((m) => m.Buildings3dLayer), { ssr: false });

type LayoutProp = Parameters<MlMap["setLayoutProperty"]>[1];
type PaintProp = Parameters<MlMap["setPaintProperty"]>[1];

const HILLSHADE = "terrain-shade";
const DEM_SHADE = "terrain-dem-shade";
// Terrain and hillshade read the same tiles through separate sources: MapLibre renders both better that way.
const DEM_3D = "terrain-dem-3d";
const COUNTIES = "county-lines";

/** Our county lines for zoomed-out views, fetched once (scripts/vendor-county-lines.mjs). */
let countyLines: Promise<GeoJSONSourceSpecification["data"] | null> | null = null;
const loadCountyLines = () =>
  (countyLines ??= fetch("/vendor/us-county-lines.json")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => {
      countyLines = null;
      return null;
    }));

function removeLayer(map: MlMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id);
}
function removeSource(map: MlMap, id: string) {
  if (map.getSource(id)) map.removeSource(id);
}

/**
 * Applies the map style (lib/map/style.ts) to the map it's mounted in: the
 * basemap's borders, roads, labels and colours, terrain shading
 * (lib/map/shading.ts), county lines when zoomed out and, where `allow3d`,
 * 3D terrain and buildings with tilting. `restyle` has the last word on how the basemap
 * looks (broadcast mode).
 */
export function BasemapStyle({ allow3d, restyle }: { allow3d: boolean; restyle?: (style: MapStyle, dark: boolean) => MapStyle }) {
  const { map, baseLayers, dark, satellite, font } = useMapContext();
  const chosen = useMapStyleStore((s) => s.style);
  const style = useMemo(() => restyle?.(chosen, dark || satellite) ?? chosen, [restyle, chosen, dark, satellite]);
  // For what is drawn a moment later, in the colours of then.
  const latest = useRef(style);
  useEffect(() => {
    latest.current = style;
  });
  const points = useMemo(() => insertionPoints(baseLayers), [baseLayers]);

  // The basemap's own layers.
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const op of basemapOps(baseLayers, style, { dark, satellite })) {
      if (!map.getLayer(op.id)) continue;
      if (op.filter) map.setFilter(op.id, op.filter as FilterSpecification);
      for (const [prop, value] of Object.entries(op.layout)) map.setLayoutProperty(op.id, prop as LayoutProp, value as never);
      for (const [prop, value] of Object.entries(op.paint)) map.setPaintProperty(op.id, prop as PaintProp, value as never);
    }
  }, [map, baseLayers, style, dark, satellite]);

  // Names of airports and peaks, on basemaps without them.
  const { poiLabels, labelSize, roadLabels, streetLines } = style;
  useEffect(() => {
    if (!mapAlive(map)) return;
    const own = placeNamesOfOurOwn(baseLayers, { ...DEFAULT_MAP_STYLE, poiLabels, labelSize }, { dark, satellite }, font);
    if (!own) return;
    // When the map opens they're in its style already (lib/map/dress).
    for (const layer of own.layers) if (!map.getLayer(layer.id as string)) map.addLayer(layer as unknown as AddLayerObject, own.before && map.getLayer(own.before) ? own.before : undefined);
    return () => {
      if (mapAlive(map)) for (const layer of own.layers) removeLayer(map, layer.id as string);
    };
  }, [map, baseLayers, poiLabels, labelSize, dark, satellite, font]);

  // Main streets' names a little farther out than the basemap has them.
  useEffect(() => {
    if (!mapAlive(map)) return;
    const early = earlyStreetNames(baseLayers, { ...DEFAULT_MAP_STYLE, roadLabels, streetLines, labelSize }, { dark, satellite });
    // As our own names: there already when the map opens.
    for (const layer of early.layers) if (!map.getLayer(layer.id as string)) map.addLayer(layer as unknown as AddLayerObject, early.before && map.getLayer(early.before) ? early.before : undefined);
    return () => {
      if (mapAlive(map)) for (const layer of early.layers) removeLayer(map, layer.id as string);
    };
  }, [map, baseLayers, roadLabels, streetLines, labelSize, dark, satellite]);

  // Terrain shading.
  const shade = style.hillshade;
  const ground = groundOf({ satellite, land: style.land, dark });
  // The layer stays while only its strength or colours change.
  const shading = shade > 0;
  const paint = useRef<Record<string, unknown>>({});
  useEffect(() => {
    paint.current = hillshadePaint(shade, ground);
    if (!mapAlive(map) || !map.getLayer(HILLSHADE)) return;
    for (const [prop, value] of Object.entries(paint.current)) map.setPaintProperty(HILLSHADE, prop as PaintProp, value as never);
  }, [map, shade, ground]);
  useEffect(() => {
    if (!mapAlive(map) || !shading) return;
    map.addSource(DEM_SHADE, elevationSource());
    const before = points.hillshade && map.getLayer(points.hillshade) ? points.hillshade : SLOTS.base;
    map.addLayer({ id: HILLSHADE, type: "hillshade", source: DEM_SHADE, paint: paint.current as never }, map.getLayer(before) ? before : undefined);
    return () => {
      if (!mapAlive(map)) return;
      removeLayer(map, HILLSHADE);
      removeSource(map, DEM_SHADE);
    };
  }, [map, shading, points.hillshade]);

  // County lines when zoomed out, handing over to the basemap's own at its county zoom. On a plain map they're all there is.
  const allCounties = style.counties.show === "always" || (isPlain(baseLayers) && style.counties.show !== "off");
  useEffect(() => {
    if (!mapAlive(map) || !allCounties) return;
    let alive = true;
    void loadCountyLines().then((data) => {
      if (!alive || !data || !mapAlive(map) || map.getSource(COUNTIES)) return;
      map.addSource(COUNTIES, { type: "geojson", data, maxzoom: 10, tolerance: 0.6 });
      const before = points.counties && map.getLayer(points.counties) ? points.counties : SLOTS.base;
      map.addLayer(
        {
          id: COUNTIES,
          type: "line",
          source: COUNTIES,
          minzoom: 3.5,
          maxzoom: points.countyMinzoom,
          layout: { "line-join": "round" },
          paint: { "line-color": countyLineColor(baseLayers, latest.current, dark), "line-width": countyLineWidth(latest.current.counties.width) as never },
        },
        map.getLayer(before) ? before : undefined,
      );
    });
    return () => {
      alive = false;
      if (!mapAlive(map)) return;
      removeLayer(map, COUNTIES);
      removeSource(map, COUNTIES);
    };
  }, [map, allCounties, points, baseLayers, dark]);
  const countyColor = countyLineColor(baseLayers, style, dark);
  const countyWidth = style.counties.width;
  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer(COUNTIES)) return;
    map.setPaintProperty(COUNTIES, "line-color", countyColor);
    map.setPaintProperty(COUNTIES, "line-width", countyLineWidth(countyWidth) as never);
  }, [map, countyColor, countyWidth]);

  // Nobody turns a flat map by accident: Shift with the arrow keys and two fingers would, with no way back in sight.
  useEffect(() => {
    if (!mapAlive(map)) return;
    map.keyboard.disableRotation();
    map.touchZoomRotate.disableRotation();
  }, [map]);
  // The ground first, so that a map that begins to tilt has its mountains.
  const terrain = allow3d && style.terrain3d;
  useEffect(() => {
    if (!mapAlive(map) || !terrain) return;
    map.addSource(DEM_3D, elevationSource());
    map.setTerrain({ source: DEM_3D, exaggeration: latest.current.exaggeration });
    // In 3D, MapLibre keeps the ground as pictures. It paints them anew when a value is set but not while the value
    // fades, so they would stay as they were when the fade began: another radar scan, or the old colors.
    const fading = () => {
      if (map.style.hasTransitions()) map.terrain?.tileManager.releaseAllRTT();
    };
    map.on("render", fading);
    return () => {
      map.off("render", fading);
      if (!mapAlive(map)) return;
      map.setTerrain(null);
      removeSource(map, DEM_3D);
    };
  }, [map, terrain]);
  // The map tilts and turns (right-drag, two fingers, Shift with the arrow keys) while something stands on it. The page
  // has the button that lays it flat again (hooks/use-map-tilt).
  const tilting = allow3d && tilts(style);
  const begun = useRef<MlMap | null>(null);
  /** The map that is on its way back to flat. */
  const flattening = useRef<MlMap | null>(null);
  useEffect(() => {
    // A map made while 3D is on already has the tilt it should have, also a flat one (map-view.tsx).
    const fresh = begun.current !== map;
    begun.current = map;
    if (!mapAlive(map) || !tilting) return;
    const tiltable = map.getMaxPitch() > 0;
    map.setMaxPitch(MAX_PITCH);
    map.setTransformCameraUpdate(({ zoom, pitch }) => (pitch > maxPitchAt(zoom) ? { pitch: maxPitchAt(zoom) } : {}));
    map.dragRotate.enable();
    map.touchPitch.enable();
    map.keyboard.enableRotation();
    map.touchZoomRotate.enableRotation();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Switched on again before it was flat: up again too.
    const again = flattening.current === map;
    flattening.current = null;
    if ((map.getPitch() < 5 && !(fresh && tiltable)) || again) map.easeTo({ pitch: START_PITCH, duration: reduced ? 0 : 900 });
    return () => {
      if (!mapAlive(map)) return;
      map.dragRotate.disable();
      map.touchPitch.disable();
      map.keyboard.disableRotation();
      map.touchZoomRotate.disableRotation();
      // Back to flat and north up; tilting stays locked once it's there.
      flattening.current = map;
      map.easeTo({ pitch: 0, bearing: 0, duration: reduced ? 0 : 600 });
      const flat = () => {
        if (flattening.current === map) flattening.current = null;
        if (!mapAlive(map) || map.dragRotate.isEnabled()) return;
        // Another move can cut this one short: then the rest at once, as nothing else would turn a flat map back.
        if (map.getBearing()) map.setBearing(0);
        map.setMaxPitch(0);
      };
      // Without a movement it's there already, and nothing would say so.
      if (map.isMoving()) map.once("moveend", flat);
      else flat();
    };
  }, [map, tilting]);
  useEffect(() => {
    if (!mapAlive(map) || !tilting) return;
    map.setSky(skyFor({ dark, satellite }) as SkySpecification);
    const behind = map.getContainer().style;
    const before = behind.backgroundColor;
    behind.backgroundColor = hazeOf({ dark, satellite });
    return () => void (behind.backgroundColor = before);
  }, [map, tilting, dark, satellite]);
  const exaggeration = style.exaggeration;
  useEffect(() => {
    if (mapAlive(map) && map.getTerrain()) map.setTerrain({ source: DEM_3D, exaggeration });
  }, [map, exaggeration]);

  return allow3d && style.buildings3d ? <Buildings3dLayer terrain={terrain} /> : null;
}
