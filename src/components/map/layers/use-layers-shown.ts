"use client";

import { useEffect } from "react";
import { mapAlive, useMapContext } from "../map-view";

/** Puts layers of ours away for a while, with all that's in them: they're there again at once. Call it after what adds them. */
export function useLayersShown(ids: readonly string[], shown: boolean) {
  const { map } = useMapContext();
  const all = ids.join();
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const id of all.split(",")) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
  }, [map, all, shown]);
}
