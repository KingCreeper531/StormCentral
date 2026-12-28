"use client";

import { useEffect, useRef } from "react";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import type { Insets } from "@/lib/map-labels";
import type { StormMark } from "@/lib/map-marks";
import { mapLook } from "@/lib/map-mark-colors";
import type { TvsDetection } from "@/lib/tvs-marks";
import { useMapContext } from "../map-context";
import { StormMarksControl } from "./storm-marks-control";
import { useMarkColors } from "./use-mark-colors";

export type { StormMark, StormMarkKind } from "@/lib/map-marks";

const NONE: readonly LatLon[] = [];
const NO_DETECTIONS: readonly TvsDetection[] = [];
const NO_PADDING: Partial<Insets> = {};

/**
 * The storms that matter here, as dashed arrows from where the radar last saw them, through where they are now (the
 * dot), to where they're going, each with its time on empty map beside the warning and a thin line to the storm.
 * Dashed because it's our estimate: what the screen says about them must say so.
 *
 * Labels keep off the warning area, the arrows, the place and its name, each other, `padding` (the map's covered
 * edges), the rotation triangles and everything marked MAP_OVERLAY; with no room they shrink to a tag beside the storm, then go. Decoration
 * for screen readers: the same times must be in the column.
 */
export function StormMarksLayer({
  marks,
  place,
  now,
  area = null,
  padding = NO_PADDING,
  avoid = NONE,
  detections = NO_DETECTIONS,
  labels = true,
}: {
  marks: readonly StormMark[];
  place: LatLon | null;
  now: number;
  /** The warning area the labels stay out of. */
  area?: PolygonalGeometry | null;
  /** Edges of the map covered by the column, the player, the sheet… (px). */
  padding?: Partial<Insets>;
  /** Report marks and other storms' dots: covered only when there's nowhere better. */
  avoid?: readonly LatLon[];
  /** The rotation triangles on the map (TvsLayer): never covered, and the dot where a storm is now goes while it would lie under one. */
  detections?: readonly TvsDetection[];
  /** Off: the arrows alone. */
  labels?: boolean;
}) {
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  const control = useRef<StormMarksControl | null>(null);
  const first = useRef(colors);
  const look = mapLook({ dark, satellite });

  useEffect(() => {
    if (!map) return;
    const c = new StormMarksControl(map, first.current);
    control.current = c;
    return () => {
      control.current = null;
      c.destroy();
    };
  }, [map]);

  useEffect(() => {
    first.current = colors;
    control.current?.update({ marks, place, now, area, padding, avoid, detections, labels, colors, look });
  }, [map, marks, place, now, area, padding, avoid, detections, labels, colors, look]);
  return null;
}
