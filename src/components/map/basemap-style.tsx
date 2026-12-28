"use client";

import type { AddLayerObject, FilterSpecification, GeoJSONSourceSpecification, Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  basemapOps,
  countyLineColor,
  countyLineWidth,
  DEFAULT_MAP_STYLE,
  earlyStreetNames,
  insertionPoints,
  isPlain,
  placeNamesOfOurOwn,
  tilts,
  type MapStyle,
} from "@/lib/map/style";
import { COUNTY_OVER_ZOOM } from "@/lib/map/street-lines";
import { groundOf, hillshadePaint } from "@/lib/map/shading";
import { untilThere } from "@/lib/until-there";
import { useMapStyleStore } from "@/store/map-style-store";
import { useStorm3d } from "@/store/storm-3d-store";
import { GrayRadar } from "../radar/gray-radar";
import { later } from "../ui/later";
import { DEM_SHADE, elevationSource, HILLSHADE } from "./elevation-protocol";
import { mapAlive, SLOTS, useMapContext } from "./map-context";

// Their code comes with their switches, and is asked for until it's there.
export const loadTerrain = untilThere(() => import("./layers/terrain-3d-layer").then((m) => m.Terrain3dLayer));
/** Tilting and turning: while something is in 3D. */
export const loadTilt = untilThere(() => import("./layers/tilt-layer").then((m) => m.TiltLayer));
const Terrain3dLayer = later(loadTerrain);
const TiltLayer = later(loadTilt);
const Buildings3dLayer = later(untilThere(() => import("./layers/buildings-3d-layer").then((m) => m.Buildings3dLayer)));

type LayoutProp = Parameters<MlMap["setLayoutProperty"]>[1];
type PaintProp = Parameters<MlMap["setPaintProperty"]>[1];

const COUNTIES = "county-lines";
/** The shading goes on without the ground in 3D after this. */
const GROUND_LATE_MS = 5_000;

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
  const { map, baseLayers, dark, satellite, font, countiesOver } = useMapContext();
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
    for (const op of basemapOps(baseLayers, style, { dark, satellite, countiesOver })) {
      if (!map.getLayer(op.id)) continue;
      if (op.filter) map.setFilter(op.id, op.filter as FilterSpecification);
      for (const [prop, value] of Object.entries(op.layout)) map.setLayoutProperty(op.id, prop as LayoutProp, value as never);
      for (const [prop, value] of Object.entries(op.paint)) map.setPaintProperty(op.id, prop as PaintProp, value as never);
    }
  }, [map, baseLayers, style, dark, satellite, countiesOver]);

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
  // A storm in 3D stands over flat ground: the ground's heights can be drawn larger than they are.
  const storm = useStorm3d((s) => s.map === map);
  const terrain = allow3d && style.terrain3d && !storm;
  const own = groundOf({ satellite, land: style.land, dark });
  // In 3D the ground of a dark map has colors of its own, unless the person picked one; none beside old radar in gray, as theirs are grays.
  const [grayRadar, setGrayRadar] = useState(false);
  const relief = terrain && own === "dark" && !style.land && !grayRadar;
  const ground = relief ? "relief" : own;
  // The layer stays while only its strength or colours change.
  // On a map that opens in 3D it waits for the ground: without that, its tiles would come as fine out to the horizon.
  const [grounded, setGrounded] = useState(!terrain);
  if (!terrain && !grounded) setGrounded(true);
  // Not for ever: its file may be late, or not come at all.
  useEffect(() => {
    if (grounded) return;
    const late = setTimeout(setGrounded, GROUND_LATE_MS, true);
    return () => clearTimeout(late);
  }, [grounded]);
  const shading = shade > 0 && grounded;
  const paint = useRef<Record<string, unknown>>({});
  useEffect(() => {
    paint.current = hillshadePaint(shade, ground);
    if (!mapAlive(map) || !map.getLayer(HILLSHADE)) return;
    for (const [prop, value] of Object.entries(paint.current)) map.setPaintProperty(HILLSHADE, prop as PaintProp, value as never);
  }, [map, shade, ground]);
  useEffect(() => {
    if (!mapAlive(map) || !shading) return;
    map.addSource(DEM_SHADE, elevationSource(map, DEM_SHADE));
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
          maxzoom: countiesOver ? Math.min(COUNTY_OVER_ZOOM, points.countyMinzoom) : points.countyMinzoom,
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
  }, [map, allCounties, points, baseLayers, dark, countiesOver]);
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
  return (
    <>
      {allow3d && (tilts(style) || storm) && <TiltLayer style={style} horizon={!restyle && !storm} />}
      {terrain && <GrayRadar tell={setGrayRadar} />}
      {terrain && <Terrain3dLayer exaggeration={style.exaggeration} relief={relief} onGround={setGrounded} />}
      {allow3d && style.buildings3d && <Buildings3dLayer terrain={terrain} shadows={style.shadows} />}
    </>
  );
}
