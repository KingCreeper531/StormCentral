"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useStormCells } from "@/hooks/queries";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import { airEstimate } from "@/lib/broadcast/estimate";
import { airTime, timeWords } from "@/lib/broadcast/model";
import { useT } from "@/lib/i18n/use-t";
import type { PathPlace } from "@/lib/storm-path";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, useMapContext } from "../map/map-view";
import { AirMarksControl } from "./air-marks-control";
import { useAirShared } from "./air-shared";
import { useAirMeasure } from "./use-air-measure";

const NO_CELLS: never[] = [];

/**
 * The on-air marks on the map (inside MapView): the leading warning's thick
 * outline and tint, the others' thin ones, the towns' names in letters that
 * can be read in a small video, and our own estimate of the storm's way. In
 * place of the radar page's own warnings, storm tracks and basemap names.
 */
export function AirMarks({ others }: { /** "Warnings" is on in Layers. */ others: boolean }) {
  const t = useT();
  const { map } = useMapContext();
  const shared = useAirShared();
  const { measure, family } = useAirMeasure();
  // Someone who took the names off their map gets only the place's and the leading warning's.
  const small = useMapStyleStore((s) => s.style.placeLabels);
  const [towns, setTowns] = useState<PathPlace[]>([]);
  const { lead, motion, place, estimate: wanted, archived, now, timeZone } = shared;

  const storms = useStormCells(wanted && !archived && !!lead).data?.cells;
  const cells = archived ? NO_CELLS : (storms ?? NO_CELLS);
  const e = useMemo(() => (wanted && lead ? airEstimate({ lead, motion, cells, place, towns, now }) : null), [wanted, lead, motion, cells, place, towns, now]);
  useTimePrefs();
  const at = e ? timeWords(airTime(e.at, timeZone, t), t) : "";
  const estimate = useMemo(() => e && { from: e.from, to: e.to, texts: [t("Storm near {place}", { place: e.name }), t("about {time}, our estimate", { time: at })] as const }, [e, at, t]);

  const control = useRef<AirMarksControl | null>(null);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const c = new AirMarksControl(map, setTowns);
    control.current = c;
    return () => {
      control.current = null;
      c.destroy();
    };
  }, [map]);
  useEffect(() => {
    control.current?.update({ shared, others, small, estimate, measure, family });
  }, [map, shared, others, small, estimate, measure, family]);
  return null;
}
