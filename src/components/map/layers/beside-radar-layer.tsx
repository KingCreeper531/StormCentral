"use client";

import type { RadarLoop } from "@/hooks/use-radar-loop";
import { MatchedFrames } from "./intl-radar-layer";

/** NOAA's mosaics of other areas on the map (southeast Alaska beside Seattle), under the loop and at its times. */
export function BesideRadarLayers({ loop, opacity }: { loop: RadarLoop; opacity: number }) {
  return loop.beside.map((b) => <MatchedFrames key={b.id} frames={b.frames} index={b.index[loop.drawn.index] ?? -1} opacity={opacity} crossfadeMs={loop.crossfadeMs} shownOnly={loop.newestOnly} going={b.index[loop.going] ?? -1} onWait={loop.onWait} />);
}
