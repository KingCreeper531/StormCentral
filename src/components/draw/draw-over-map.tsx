"use client";

import type { Map as MlMap } from "maplibre-gl";
import { DrawCanvas, DrawToolbar } from "./draw-tools";

/** Drawing on Radar's map: what takes the strokes, and the tools for them. */
export function DrawOverMap({ map, wide }: { map: MlMap | null; wide: boolean }) {
  return (
    <>
      <DrawCanvas map={map} />
      <DrawToolbar map={map} wide={wide} />
    </>
  );
}
