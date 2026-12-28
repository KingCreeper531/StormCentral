"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { useRadarLoop, type RadarLoop, type RadarLoopOptions } from "@/hooks/use-radar-loop";
import type { SatelliteImage } from "../map/layers/satellite-layer";

/**
 * The loop lives in a provider of its own: it changes with every frame, a few times a second, and only what shows
 * the frame (the radar layer, the time bar, the legend's caption) is drawn again. The column, its lists and the
 * other map layers are the provider's children, so they aren't.
 */
interface LoopState {
  loop: RadarLoop;
  /** The satellite picture on screen, for its caption. */
  satImage: SatelliteImage | null;
  setSatImage: (i: SatelliteImage | null) => void;
}
const Ctx = createContext<LoopState | null>(null);

export function LoopProvider({ options, children }: { options: RadarLoopOptions; children: React.ReactNode }) {
  const loop = useRadarLoop(options);
  const [satImage, setSatImage] = useState<SatelliteImage | null>(null);
  const value = useMemo(() => ({ loop, satImage, setSatImage }), [loop, satImage]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Null where there's no loop: Broadcast mode's controls while they show the Pro panels. */
export const useLoopMaybe = () => useContext(Ctx);
/** What's on the map is still to come. */
export function useLater(): boolean {
  const { frames, index } = useLoop().loop.drawn;
  return !!frames[index]?.forecast;
}
export function useLoop(): LoopState {
  const v = useLoopMaybe();
  if (!v) throw new Error("useLoop needs a LoopProvider");
  return v;
}
