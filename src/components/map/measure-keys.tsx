"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useState, type RefObject } from "react";
import type { LatLon } from "@/lib/geo";
import { Told } from "../ui/told";
import { MapCross, useMapKeys, usePointWords } from "./map-keys";

export type Ends = { a: LatLon | null; b: LatLon | null };
const same = (p: LatLon | null, q: LatLon) => !!p && Math.abs(p.lat - q.lat) < 1e-6 && Math.abs(p.lon - q.lon) < 1e-6;

/** Measuring with the keyboard (map-keys): the line follows the cross as it follows a mouse. Its code comes with the card. */
export function MeasureKeys({ map, box, ends, onEnds, onMiddle, onClose }: { map: MlMap; box: RefObject<HTMLElement | null>; ends: Ends; onEnds: (e: Ends) => void; /** Where the cross is; null: the keyboard isn't used. */ onMiddle: (p: LatLon | null) => void; onClose: () => void }) {
  const say = usePointWords();
  /** What was just done, until the map moves on. */
  const [done, setDone] = useState<{ text: string; at: LatLon } | null>(null);
  const { a, b } = ends;
  const middle = useMapKeys({
    map,
    box,
    onPoint: (at) => {
      if (a && !b) {
        if (same(a, at)) return;
        onEnds({ a, b: at });
        setDone({ text: say.set(2, a, at), at });
      } else {
        onEnds({ a: at, b: null });
        setDone({ text: `${say.set(1)}, ${say.where(at)}`, at });
      }
    },
    onBack: (at) => {
      if (!a) return;
      onEnds({ a: b ? a : null, b: null });
      setDone({ text: say.back(b ? 2 : 1), at });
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
  const now = done && same(done.at, middle.at) ? done.text : a && !b ? say.between(a, middle.at) : say.where(middle.at);
  return (
    <>
      <MapCross x={middle.x} y={middle.y} />
      <Told>{now}</Told>
    </>
  );
}
