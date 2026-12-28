"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { LatLon } from "@/lib/geo";
import { WarningFramer, type FramedMap, type FramedView } from "@/lib/map-framer";
import { WIDE_ZOOM } from "@/lib/map-framing";
import type { Insets } from "@/lib/map-labels";
import type { StormMark } from "@/lib/map-marks";
import { useAppStore } from "@/store/app-store";

const NONE: readonly StormMark[] = [];
const NO_PADDING: Partial<Insets> = {};

/**
 * Opens the map on the warning over the place (the whole warning, the storms' arrows and the place, in the part of
 * the map that's free), once per warning and only while nobody has moved, zoomed or tapped it. Lives next to the
 * MapView, which hands over its map with `onReady` (each time it builds one), so the rules outlast a change of theme.
 */
export function useWarningFrame({
  map,
  alert,
  place,
  marks = NONE,
  now,
  padding = NO_PADDING,
  openingZoom = WIDE_ZOOM,
  enabled = true,
  movable = true,
}: {
  map: MlMap | null;
  /** The most serious warning that covers the place, if any. */
  alert: Pick<WeatherAlert, "id" | "references" | "geometry"> | null | undefined;
  place: LatLon;
  marks?: readonly StormMark[];
  now: number;
  /** The map's covered edges, the same ones its camera uses. */
  padding?: Partial<Insets>;
  /** The zoom the map opens at without a warning. */
  openingZoom?: number;
  /** Off while the map was opened for something else (a link to a place or a warning, a selection). */
  enabled?: boolean;
  /** False for a map that only shows (`interactive={false}`): scrolling the page over it leaves the view alone. */
  movable?: boolean;
}): {
  /** "warning" while the map shows the warning's view, "wide" after Wide view, null once the person took over. */
  view: FramedView;
  showWide: () => void;
  showWarning: () => void;
  /** For MapView's `onMap`: a warning that's known by then is in view from the first thing drawn. `goesOn`: something stood in for the map until now. */
  opens: (map: FramedMap, goesOn?: boolean) => void;
  /** For buttons that zoom or move the map themselves: from then on it's the person's. */
  touched: () => void;
} {
  const [view, setView] = useState<FramedView>(null);
  const [framer] = useState(() => new WarningFramer(setView));

  useEffect(() => {
    if (!map) return;
    framer.attach(map, movable);
    return () => framer.detach();
  }, [map, movable, framer]);

  const travelling = useAppStore((s) => s.location.source === "gps");
  const { lat, lon } = place;
  useEffect(() => {
    framer.update({
      alert: alert ? { id: alert.id, references: alert.references, geometry: alert.geometry } : null,
      place: { lat, lon },
      travelling,
      marks,
      now,
      padding,
      openingZoom,
      enabled,
    });
  }, [framer, map, alert, lat, lon, travelling, marks, now, padding, openingZoom, enabled]);

  return useMemo(() => ({ view, opens: (map, goesOn) => framer.attach(map, movable, goesOn), showWide: framer.showWide, showWarning: framer.showWarning, touched: framer.touched }), [view, movable, framer]);
}
