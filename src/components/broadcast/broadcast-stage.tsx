"use client";

import { Layers } from "lucide-react";
import type { Map as MlMap, MapMouseEvent } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useSize } from "@/hooks/use-height";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { COVERED_BELOW } from "@/lib/broadcast/layout";
import { useT } from "@/lib/i18n/use-t";
import { isDarkBasemap, resolveBasemap } from "@/lib/map/style";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { ExportLoopButton } from "../radar/export-loop-dialog";
import type { RadarData } from "../radar/use-radar-data";
import { IconButton } from "../ui/button";
import { AirPicture } from "./air-picture";
import { NOTHING_SHARED, useAirShared } from "./air-shared";
import { BroadcastControls, useSceneTour } from "./broadcast-controls";
import { BroadcastDialog } from "./broadcast-dialog";
import { BroadcastLayers } from "./broadcast-layers";
import { useAir } from "./use-air";

/** The map's view as a scene to save. */
const viewOf = (map: MlMap | null, name: string) => {
  if (!map) return null;
  const c = map.getCenter();
  return { lat: c.lat, lon: c.lng, zoom: map.getZoom(), name };
};

/** The map on air is a dark one, or satellite pictures. */
function useDarkMap(satellite: boolean): boolean {
  const theme = useResolvedTheme();
  const basemap = useMapStyleStore((s) => s.style.basemap);
  return satellite || isDarkBasemap(resolveBasemap(basemap, theme));
}

/**
 * Broadcast mode on the radar map (the /broadcast page, which hides the
 * app's chrome): the on-air picture over the map (use-air.ts), a control bar
 * that hides itself, scenes and tours, loop exports with the same graphics,
 * and a layers and plugins menu. What belongs on the map itself, the outlines
 * and the towns, is drawn by AirMarks inside it, from what's shared here.
 */
export function BroadcastStage({
  data: d,
  map,
  loop,
  title,
  openingZoom,
  onExit,
  extra,
  layers,
}: {
  data: RadarData;
  map: MlMap | null;
  loop: RadarLoop;
  /** The radar product, e.g. "NEXRAD mosaic, reflectivity", for exports. */
  title: string;
  /** The zoom the place is shown at when no warning leads. */
  openingZoom: number;
  onExit: () => void;
  /** More buttons for the control bar (drawing). */
  extra?: React.ReactNode;
  /** The map's layer controls, for the layers and plugins menu. */
  layers: React.ReactNode;
}) {
  const t = useT();
  const scenes = useBroadcastStore((s) => s.scenes.length);
  const path = useBroadcastStore((s) => s.parts.path);
  const held = useAirStore((s) => s.held);
  const tour = useSceneTour(map);
  const [settings, setSettings] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);

  // Moving the map by hand leaves the scene.
  const { leave } = tour;
  useEffect(() => {
    if (!map) return;
    const onDrag = (e: MapMouseEvent | { originalEvent?: unknown }) => {
      if (e.originalEvent) leave();
    };
    map.on("dragstart", onDrag);
    return () => {
      map.off("dragstart", onDrag);
    };
  }, [map, leave]);

  const { loc, placeName, timeZone, radar } = d;
  const place = useMemo(() => ({ lat: loc.lat, lon: loc.lon, name: placeName }), [loc.lat, loc.lon, placeName]);
  const dark = useDarkMap(radar.satelliteMap);
  const [sizeRef, size] = useSize<HTMLDivElement>();
  const { lead, warnings, motion, named, now, archived, format, layout, overlay } = useAir({
    map,
    loop,
    family: d.product.family,
    place,
    all: d.alerts.all,
    openingZoom,
    scene: tour.current,
    timeZone,
    dark,
    size,
  });

  // The marks on the map.
  const town = loc.name === "My location" ? null : loc.name.split(",")[0]!.trim();
  const here = useMemo(() => (town ? { name: town, lat: loc.lat, lon: loc.lon } : null), [town, loc.lat, loc.lon]);
  const { W, H, k } = format;
  // The marks keep off the map's credit too.
  const taken = layout ? JSON.stringify([...layout.taken, ...layout.parts.filter((p) => p.part === "credit").map((p) => p.box)]) : null;
  const frame = useMemo(() => (taken ? { W, H, k, taken: JSON.parse(taken), floor: H / W > 1.6 ? H * (1 - COVERED_BELOW) : H } : null), [taken, W, H, k]);
  const estimate = path && radar.showTracks;
  useEffect(() => {
    useAirShared.setState({ lead, motion: motion ?? null, named, warnings, place: here, dark, estimate, archived, timeZone, now, frame });
  }, [lead, motion, named, warnings, here, dark, estimate, archived, timeZone, now, frame]);
  useEffect(() => () => useAirShared.setState(NOTHING_SHARED, true), []);

  return (
    <>
      <AirPicture layout={layout} held={held ? map : null} sizeRef={sizeRef} />
      <BroadcastControls
        tour={tour}
        onSettings={() => setSettings(true)}
        onExit={onExit}
        extra={
          <>
            <IconButton size="sm" label={t("Layers and plugins")} aria-pressed={layersOpen} onClick={() => setLayersOpen(!layersOpen)}>
              <Layers className="size-4" aria-hidden />
            </IconButton>
            {extra}
            <ExportLoopButton size="sm" map={map} loop={loop} speed={radar.speed} title={title} subtitle={placeName} timeZone={timeZone} overlay={overlay} />
          </>
        }
      />
      <BroadcastLayers open={layersOpen} onClose={() => setLayersOpen(false)} layers={layers} />
      <BroadcastDialog open={settings} onClose={() => setSettings(false)} currentView={() => viewOf(map, t("Scene {n}", { n: scenes + 1 }))} />
    </>
  );
}
