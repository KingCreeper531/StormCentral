"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { qk } from "@/hooks/queries";
import { useFirstAnswerComing } from "@/hooks/use-first-answer";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { useT } from "@/lib/i18n/use-t";
import type { DressedStyle } from "@/lib/map/dress";
import type { FlatCamera } from "@/lib/map/flat-camera";
import type { StormMark } from "@/lib/map-marks";
import { safeId } from "@/lib/radar/safe-id";
import { noRadarSees } from "@/lib/radar/unseen";
import type { TvsDetection } from "@/lib/tvs-marks";
import { onPaint, thePainter } from "@/lib/zones/painter";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { useMarkColors } from "../map/layers/use-mark-colors";
import { warningFeatures } from "../map/layers/warnings-style";
import { OpeningPicture } from "../map/opening-picture";
import { useLoop } from "./loop-context";
import { isCrisp } from "./map-basics";
import type { RadarData } from "./use-radar-data";

/** The map says that the radar is loading once it has been missing this long. */
const RADAR_WORDS_MS = 500;

export interface StandInProps {
  /** What the picture begins on: a map that has nothing yet, or the camera before there's a map (./map-stage). */
  on: MlMap | FlatCamera;
  /** The map, once it's made. It takes the picture over. */
  map: MlMap | null;
  /** The land's look, as soon as it's known; then the map's own. */
  dressed: DressedStyle | null;
  data: RadarData;
  marks: readonly StormMark[];
  rotations: readonly TvsDetection[];
  onEnd: () => void;
  /** The land is seen, and the warnings with it. */
  onLand?: () => void;
}

/** The land, the newest scan and the warnings until the map has drawn the same (map/opening-picture); the loop waits for it. */
export function StandIn({ on, map, dressed, data, marks, rotations, onEnd, onLand }: StandInProps) {
  const t = useT();
  const { loop } = useLoop();
  const { hold, veil } = loop;
  const { radar, alerts, loc, product } = data;
  const picture = useRef<OpeningPicture | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    hold(true);
    veil(true);
    const p = new OpeningPicture(on, { reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onScan: () => veil(false), onWait: setMissing, onGone: () => hold(false), onEnd, onLand });
    picture.current = p;
    return () => {
      picture.current = null;
      p.remove();
      hold(false);
      veil(false);
    };
  }, [on, hold, veil, onEnd, onLand]);
  // Before the page is painted again: the map lies over where the picture was.
  useLayoutEffect(() => {
    if (map) picture.current?.takeOver(map);
  }, [map]);
  const stormsComing = useFirstAnswerComing(qk.stormCells);
  useEffect(() => picture.current?.setStorms(stormsComing), [on, stormsComing]);
  useEffect(() => {
    if (dressed) picture.current?.setStyle(dressed);
  }, [on, map, dressed]);
  const scan = loop.drawn.frames[loop.drawn.index] ?? null;
  const crisp = isCrisp(data);
  const gray = loop.old?.look === "gray";
  // As hooks/use-safe-loop has it, without the code that paints for the map.
  const safe = useSafeColors() && product.family === "reflectivity";
  const mapsOwn = useMemo(() => {
    if (!scan) return null;
    const id = safe ? safeId(scan) : scan.id;
    return { id, safe: id !== scan.id };
  }, [safe, scan]);
  useEffect(() => picture.current?.setScan(scan, { opacity: radar.opacity, crisp, gray, on: mapsOwn }), [on, scan, radar.opacity, crisp, gray, mapsOwn]);
  // Known once either answer is here: the storm warnings, or the rest of the country's.
  const known = !!alerts.national.data || alerts.map.length > 0;
  // As the map does it (warnings-layer): drawn anew once the finer shapes can be.
  const painter = useSyncExternalStore(onPaint, thePainter, thePainter);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `painter`: see above
  const warnings = useMemo(() => (!alerts.drawn ? "none" : known ? warningFeatures(alerts.map) : null), [alerts.drawn, alerts.map, known, painter]);
  useEffect(() => picture.current?.setWarnings(warnings), [on, warnings]);
  // Close up zones have finer borders. Once there's a map it gets them itself.
  useEffect(() => (map ? undefined : painter?.watch(on as MlMap, alerts.map)), [map, on, painter, alerts.map]);
  const colors = useMarkColors();
  useEffect(() => picture.current?.setRotations({ detections: rotations, marks, place: loc, colors }), [on, rotations, marks, loc, colors]);
  // On the map itself: a phone's sheet covers the time bar, and a gap under a warning would read as dry weather.
  if (!missing || loop.unavailable || radar.opacity === 0 || noRadarSees(loc, data.layers.intlRadar)) return null;
  return (
    <p {...MAP_OVERLAY} className="label pointer-events-none absolute top-[var(--map-tools-top,12px)] left-[var(--map-tools-left,10px)] z-[33] animate-[air-in_0.3s_both] rounded-md bg-surface-2 px-2.5 py-1.5" style={{ animationDelay: `${RADAR_WORDS_MS}ms` }}>
      {t("Loading radar")}
    </p>
  );
}
