"use client";

import type { AddLayerObject, Map as MlMap, RasterTileSource } from "maplibre-gl";
import { useEffect, useMemo, useRef } from "react";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { askAgain } from "@/lib/radar/photo-again";
import { FAR_PHOTOS_ID, FAR_PHOTOS_SOURCE, farPhotosOpacity, photoOpacity, PHOTO_LEFT } from "@/lib/radar/photo-layers";
import { photoPaint, SATELLITE_MAP_ID, SATELLITE_MAP_SOURCE, satelliteMapPlan } from "@/lib/radar/satellite-map";
import { deviceSavesData, overUS, SHARP_GROUND_ID, sharpGround } from "@/lib/radar/sharp-ground";
import { whiteEdged } from "@/lib/radar/white-edge";
import { useMapStyleStore } from "@/store/map-style-store";
import { useAppStore } from "@/store/app-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { withoutWhiteEdge } from "../white-edge-protocol";

type PaintProp = Parameters<MlMap["setPaintProperty"]>[1];

/** The sharp pictures wait for the radar's first scan, but no longer than this. */
const RADAR_FIRST_MS = 3000;

/** Radar is on the map and the pictures of the scans that may load are in. */
function radarIsIn(map: MlMap): boolean {
  const radar = map.getStyle().layers.filter((l) => l.id.startsWith("radar-"));
  return radar.length > 0 && radar.every((l) => !("source" in l) || typeof l.source !== "string" || map.isSourceLoaded(l.source));
}

/**
 * Cloud-free satellite pictures of the ground in place of the plain basemap
 * (lib/radar/satellite-map.ts), with sharper ones over the US close in
 * (lib/radar/sharp-ground.ts): under the radar and everything else of ours,
 * with the basemap's borders, roads and place names on top. While it's
 * mounted the map style (BasemapStyle) hides the basemap's area fills, thins
 * its roads close in and turns its labels white; all of it comes back when
 * it's removed.
 */
export function SatelliteMapLayer() {
  const { map, basemap, setSatellite } = useMapContext();
  const theme = useResolvedTheme();
  const look = useAppStore((s) => s.radar.photos);
  const lines = useMapStyleStore((s) => s.style.streetLines);
  const paint = useMemo(() => {
    const saving = deviceSavesData();
    const stay = saving || !lines;
    return {
      [FAR_PHOTOS_ID]: { ...photoPaint(theme, look), "raster-opacity": farPhotosOpacity(stay) },
      [SATELLITE_MAP_ID]: { ...photoPaint(theme, look), "raster-opacity": photoOpacity([], stay) },
      [SHARP_GROUND_ID]: { ...photoPaint(theme, look, true), "raster-opacity": photoOpacity(sharpGround(saving).comes, stay, PHOTO_LEFT.sharp) },
    };
  }, [theme, look, lines]);
  const latest = useRef(paint);

  useEffect(() => {
    setSatellite(true);
    return () => setSatellite(false);
  }, [setSatellite]);

  // Another look only paints the pictures anew: they aren't loaded again.
  useEffect(() => {
    latest.current = paint;
    if (!mapAlive(map)) return;
    for (const [id, values] of Object.entries(paint)) if (map.getLayer(id)) for (const [prop, value] of Object.entries(values)) map.setPaintProperty(id, prop as PaintProp, value as never);
  }, [map, paint]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const sharp = sharpGround(deviceSavesData());
    const enough = askAgain(map, [FAR_PHOTOS_ID, SATELLITE_MAP_ID, SHARP_GROUND_ID]);
    const plan = satelliteMapPlan(map.getStyle().layers, basemap).before ?? SLOTS.base;
    const before = map.getLayer(plan) ? plan : undefined;
    map.addSource(FAR_PHOTOS_ID, { type: "raster", ...FAR_PHOTOS_SOURCE, tiles: [...FAR_PHOTOS_SOURCE.tiles] });
    map.addLayer({ id: FAR_PHOTOS_ID, type: "raster", source: FAR_PHOTOS_ID, paint: latest.current[FAR_PHOTOS_ID] } as AddLayerObject, before);
    map.addSource(SATELLITE_MAP_ID, { type: "raster", ...SATELLITE_MAP_SOURCE, tiles: [...SATELLITE_MAP_SOURCE.tiles] });
    map.addLayer({ id: SATELLITE_MAP_ID, type: "raster", source: SATELLITE_MAP_ID, paint: latest.current[SATELLITE_MAP_ID] } as AddLayerObject, before);
    map.addSource(SHARP_GROUND_ID, sharp.source);
    // Hidden, it asks for no tiles.
    let shown = false;
    let cut = false;
    map.addLayer({ id: SHARP_GROUND_ID, type: "raster", source: SHARP_GROUND_ID, minzoom: sharp.from, layout: { visibility: "none" }, paint: latest.current[SHARP_GROUND_ID] } as AddLayerObject, before);

    const place = () => {
      const b = map.getBounds();
      const view = { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
      const here = overUS(view);
      if (here && whiteEdged(view) !== cut) {
        cut = !cut;
        map.getSource<RasterTileSource>(SHARP_GROUND_ID)?.setTiles(cut ? sharp.source.tiles.map(withoutWhiteEdge) : sharp.source.tiles);
      }
      if (here === shown) return;
      shown = here;
      map.setLayoutProperty(SHARP_GROUND_ID, "visibility", here ? "visible" : "none");
    };
    const since = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      if (!mapAlive(map)) return;
      if (map.getZoom() >= sharp.from && Date.now() - since < RADAR_FIRST_MS && !radarIsIn(map)) {
        timer = setTimeout(start, 200);
        return;
      }
      place();
      map.on("moveend", place);
    };
    start();
    return () => {
      clearTimeout(timer);
      map.off("moveend", place);
      enough();
      if (!mapAlive(map)) return;
      for (const id of [FAR_PHOTOS_ID, SATELLITE_MAP_ID, SHARP_GROUND_ID]) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      }
    };
  }, [map, basemap]);

  return null;
}
