"use client";

import { useEffect, useRef } from "react";
import type { LatLon } from "@/lib/geo";
import { mapLook } from "@/lib/map-mark-colors";
import type { StormMark } from "@/lib/map-marks";
import { nextInGroup } from "@/lib/map-reports";
import type { TvsDetection } from "@/lib/tvs-marks";
import { useMapContext } from "../map-context";
import { NO_STORMS, nearestIds } from "./report-marks";
import { TvsControl } from "./tvs-control";
import { TVS_LAYER } from "./tvs-style";
import { useLayerClick } from "./use-layer-click";
import { useLayersFaint, type Strength } from "./use-layers-shown";
import { useMarkColors } from "./use-mark-colors";

const MARKS: readonly Strength[] = [[TVS_LAYER, "icon-opacity", 1], ["tvs-word", "text-opacity", 1]];

/**
 * Where a radar detected a tight, fast rotation in a storm (tornado vortex signature): the usual upside-down triangle,
 * filled for a TVS and open for an ETVS, higher up in the storm; smaller and paler where NOAA's ProbSevere sees
 * nothing at the storm (lib/tvs-rule), and as easy to tap. It's there at every zoom and on top of everything,
 * also of our own arrow, which starts at the same spot: the triangle is where the radar found the rotation at its
 * scan, the arrow says where the storm has gone since. A detection isn't a warning, and most happen without a tornado
 * (2 to 3 of 100 had one within 10 km and 30 minutes on 72 storm days of 2021 and 2022); what opens with a tap says so.
 *
 * Those that would hide each other share a triangle with their number, and further taps go through them. Screen
 * readers and the keyboard get the same detections in the Storms list.
 */
export function TvsLayer({
  detections,
  marks = NO_STORMS,
  place = null,
  debris,
  selectedId = null,
  faint = false,
  onSelect,
}: {
  detections: readonly TvsDetection[];
  marks?: readonly StormMark[];
  /** The place's marker: a triangle right there steps out from under it. */
  place?: LatLon | null;
  /** Signs of tornado debris (Pro): the triangle keeps clear of them. */
  debris?: readonly LatLon[];
  selectedId?: string | null;
  /** Over an hour that's still to come. A rotation is never put away. */
  faint?: boolean;
  onSelect?: (id: string) => void;
}) {
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  const look = mapLook({ dark, satellite });
  const control = useRef<TvsControl | null>(null);

  useEffect(() => {
    if (!map) return;
    const c = new TvsControl(map);
    control.current = c;
    return () => {
      control.current = null;
      c.destroy();
    };
  }, [map]);
  useEffect(() => {
    control.current?.update({ detections, marks, place, debris, selectedId, colors, look });
  }, [map, detections, marks, place, debris, selectedId, colors, look]);

  useLayersFaint(MARKS, faint);

  useLayerClick(onSelect ? [TVS_LAYER] : [], (e) => {
    const id = nextInGroup(nearestIds(e), selectedId);
    if (id) onSelect?.(id);
  });
  return null;
}
