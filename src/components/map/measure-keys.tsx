"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useState, type RefObject } from "react";
import type { LatLon } from "@/lib/geo";
import { measureBack, measureEnter, samePoint, type Ends } from "@/lib/map/key-points";
import { Told } from "../ui/told";
import { KeyLine, MapCross, useMapKeys, usePointWords } from "./map-keys";

/** Measuring with the keyboard (map-keys): the line follows the cross as it follows a mouse. Its code comes with the card. */
export function MeasureKeys({ map, box, words, ends, onEnds, onMiddle, onClose }: { map: MlMap; box: RefObject<HTMLElement | null>; /** Where the card has its text: the keys are written under it. */ words: RefObject<HTMLElement | null>; ends: Ends; onEnds: (e: Ends) => void; /** Where the cross is; null: the keyboard isn't used. */ onMiddle: (p: LatLon | null) => void; onClose: () => void }) {
  const say = usePointWords();
  /** What was just done, until the map moves on. */
  const [done, setDone] = useState<{ text: string; at: LatLon } | null>(null);
  const { a, b } = ends;
  const middle = useMapKeys({
    map,
    box,
    onPoint: (at) => {
      const next = measureEnter(ends, at);
      if (!next) return;
      onEnds(next);
      setDone({ text: next.b ? say.set(2, next.a, at) : `${say.set(1)}, ${say.where(at)}`, at });
    },
    onBack: (at) => {
      const back = measureBack(ends);
      if (!back) return;
      onEnds(back.ends);
      setDone({ text: say.back(back.n), at });
    },
    onEnd: onClose,
  });
  const at = middle?.at;
  const lat = at?.lat;
  const lon = at?.lon;
  useEffect(() => {
    onMiddle(lat != null && lon != null ? { lat, lon } : null);
  }, [lat, lon, onMiddle]);
  if (!middle) return null;
  const now = done && samePoint(done.at, middle.at) ? done.text : a && !b ? say.between(a, middle.at) : say.where(middle.at);
  return (
    <>
      <MapCross x={middle.x} y={middle.y} />
      <KeyLine into={words} over={map} x={middle.x} y={middle.y}>{say.keys}</KeyLine>
      <Told>{now}</Told>
    </>
  );
}
