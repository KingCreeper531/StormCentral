"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useStormCells } from "@/hooks/queries";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import { airEstimate } from "@/lib/broadcast/estimate";
import { airTime, timeWords } from "@/lib/broadcast/model";
import { useT } from "@/lib/i18n/use-t";
import type { PathPlace } from "@/lib/storm-path";
import { cellHeading } from "@/lib/feeds/cell-track";
import { tvsCells } from "@/lib/tvs-marks";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, useMapContext } from "../map/map-view";
import { AirMarksControl, type AirMarksState } from "./air-marks-control";
import { useAirShared } from "./air-shared";
import { useAirMeasure } from "./use-air-measure";

const NO_CELLS: never[] = [];
const NO_ROTATIONS: AirMarksState["rotations"] = [];

/**
 * The on-air marks on the map (inside MapView): the leading warning's thick
 * outline and tint, the others' thin ones, the towns' names in letters that
 * can be read in a small video, a triangle where a radar detected rotation,
 * and our own estimate of the storm's way. In
 * place of the radar page's own warnings, storm tracks and basemap names.
 */
export function AirMarks({ others, rotations }: { /** "Warnings" is on in Layers. */ others: boolean; /** So is "Radar-detected rotation". */ rotations: boolean }) {
  const t = useT();
  const { map } = useMapContext();
  const shared = useAirShared();
  const { measure, family } = useAirMeasure();
  // Someone who took the names off their map gets only the place's and the leading warning's.
  const small = useMapStyleStore((s) => s.style.placeLabels);
  const [towns, setTowns] = useState<PathPlace[]>([]);
  const times = useTimePrefs();
  const { lead, motion, place, estimate: wanted, archived, now, timeZone } = shared;

  const storms = useStormCells(!archived && (rotations || (wanted && !!lead))).data?.cells;
  const cells = archived ? NO_CELLS : (storms ?? NO_CELLS);
  const e = useMemo(() => (wanted && lead ? airEstimate({ lead, motion, cells, place, towns, now }) : null), [wanted, lead, motion, cells, place, towns, now]);
  const at = e ? timeWords(airTime(e.at, timeZone, t), t) : "";
  const estimate = useMemo(() => e && { from: e.from, to: e.to, cell: e.cell, texts: [t("Storm near {place}", { place: e.name }), e.soon ? t("any minute, our estimate") : e.cell ? t("about {time}, our estimate", { time: at }) : t("may come this way, our estimate")] as const }, [e, at, t]);

  const found = useMemo(
    () => (rotations ? tvsCells(cells).map((c) => ({ ...c, headingDeg: c.motion && cellHeading(c.motion), scan: airTime(Date.parse(c.time), timeZone, t) })) : NO_ROTATIONS),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `times`: a change of clock writes them anew.
    [rotations, cells, timeZone, t, times],
  );
  const rotationWords = t("Radar-detected rotation");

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
    control.current?.update({ shared, others, small, estimate, rotations: found, rotationWords, measure, family });
  }, [map, shared, others, small, estimate, found, rotationWords, measure, family]);
  return null;
}
