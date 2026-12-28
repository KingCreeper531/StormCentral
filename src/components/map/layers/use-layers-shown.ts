"use client";

import type { ExpressionSpecification } from "maplibre-gl";
import { useEffect } from "react";
import { mapAlive, useMapContext } from "../map-context";

/** Puts layers of ours away for a while, with all that's in them: they're there again at once. Call it after what adds them. */
export function useLayersShown(ids: readonly string[], shown: boolean) {
  const { map } = useMapContext();
  const all = ids.join();
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const id of all.split(",")) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
  }, [map, all, shown]);
}

/** How strong a sign of now is over an hour that's still to come: there, but clearly of another moment. */
export const FAINT = 0.4;
/** A layer, its opacities, and how strong they are otherwise. */
export type Strength = readonly [layer: string, opacity: "circle-opacity" | "circle-stroke-opacity" | "icon-opacity" | "text-opacity", full: number | ExpressionSpecification];

/** Draws layers of ours faint for a while. They stay where they are and can be pressed. Call it after what adds them. */
export function useLayersFaint(layers: readonly Strength[], faint: boolean) {
  const { map } = useMapContext();
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [id, opacity, full] of layers) if (map.getLayer(id)) map.setPaintProperty(id, opacity, faint ? FAINT : full);
  }, [map, layers, faint]);
}
