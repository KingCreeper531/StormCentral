"use client";

import { AttributionControl, type Map as MlMap } from "maplibre-gl";
import { useEffect, useState } from "react";
import { splitCredits } from "@/lib/map/credits";
import { mapAlive } from "../map/map-context";

const NONE: readonly string[] = [];

/** The credits of everything on the map, in plain words: MapLibre's own list, kept off the page, so it always names what is on it. */
export function useCredits(map: MlMap | null): readonly string[] {
  const [credits, setCredits] = useState(NONE);
  useEffect(() => {
    if (!map) return;
    const control = new AttributionControl({ compact: false });
    const box = control.onAdd(map);
    const read = () => {
      const next = splitCredits(box.querySelector(".maplibregl-ctrl-attrib-inner")?.textContent ?? "");
      setCredits((prev) => (prev.join("|") === next.join("|") ? prev : next));
    };
    const watch = new MutationObserver(read);
    watch.observe(box, { childList: true, subtree: true, characterData: true });
    read();
    return () => {
      watch.disconnect();
      // The map may be gone already: a theme switch builds a new one.
      if (mapAlive(map)) control.onRemove();
    };
  }, [map]);
  return credits;
}
