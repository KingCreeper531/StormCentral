"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import type { FlatCamera } from "@/lib/map/flat-camera";
import { mapLook } from "@/lib/map-mark-colors";
import { nameRule, placeLabel, type StormMark } from "@/lib/map-marks";
import { isSmallMap } from "../map/layers/mark-dom";
import { placeMark } from "../map/layers/place-mark";
import { useMarkColors } from "../map/layers/use-mark-colors";

/** The map's own marker comes in the same moment the map says it's there; for as long both lie on each other. */
const TOGETHER_MS = 150;

/**
 * The place's disc and name on the picture before the map: they show whether one is inside a warned area. Along with the
 * camera, then with the map, until the map has its own (map/layers/user-marker), which looks the same. `there`: it does.
 */
export function EarlyPlace({ on, place, storms, dark, there }: { on: MlMap | FlatCamera; place: { lat: number; lon: number; name: string }; storms: readonly Pick<StormMark, "now">[]; dark: boolean; there: boolean }) {
  const t = useT();
  const colors = useMarkColors();
  const host = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(there);
  useEffect(() => {
    if (!there) return;
    const id = setTimeout(() => setGone(true), TOGETHER_MS);
    return () => clearTimeout(id);
  }, [there]);
  const { lat, lon, name } = place;
  const label = placeLabel(name === "My location" ? t("My location") : name);
  const storm = storms.length > 0;
  const rule = useMemo(() => nameRule({ lat, lon }, storms), [lat, lon, storms]);
  const look = mapLook({ dark, satellite: false });
  useLayoutEffect(() => {
    if (gone) return;
    // Both have what's asked of them here.
    const map = on as MlMap;
    const { el, r, put } = placeMark({ small: isSmallMap(map), colors, label, look: storm ? "light" : look, says: t("Selected location") });
    el.style.position = "absolute";
    host.current!.append(el);
    const place = () => {
      const at = map.project([lon, lat]);
      el.style.transform = `translate(${at.x - r}px,${at.y - r}px)`;
      put(at, map.getContainer(), rule);
    };
    place();
    const events = ["move", "moveend", "resize"] as const;
    for (const type of events) map.on(type, place);
    document.fonts?.addEventListener("loadingdone", place);
    return () => {
      for (const type of events) map.off(type, place);
      document.fonts?.removeEventListener("loadingdone", place);
      el.remove();
    };
  }, [on, lat, lon, t, colors, label, storm, look, rule, gone]);
  return gone ? null : <div ref={host} className="pointer-events-none absolute inset-0 overflow-hidden" />;
}
