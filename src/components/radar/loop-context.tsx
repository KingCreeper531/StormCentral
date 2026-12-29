"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useRadarLoop, type RadarLoop, type RadarLoopOptions } from "@/hooks/use-radar-loop";

/**
 * The loop lives in a provider of its own: it changes with every frame, a few times a second, and only what shows
 * the frame (the radar layer, the time bar, the legend's caption) is drawn again. The column, its lists and the
 * other map layers are the provider's children, so they aren't.
 */
interface LoopState {
  loop: RadarLoop;
  /** What the layers that draw pictures or lightning say of themselves: which picture is on, or that there is none. */
  said: Partial<Record<Saying, LayerSaid | null>>;
  say: (who: Saying, what: LayerSaid | null) => void;
}
type Saying = "satellite" | "lightning";
export interface LayerSaid {
  text: string;
  /** Nothing of it is on the map: that mustn't pass for "nothing there". */
  failed?: boolean;
}
const Ctx = createContext<LoopState | null>(null);

export function LoopProvider({ options, children }: { options: RadarLoopOptions; children: React.ReactNode }) {
  const loop = useRadarLoop(options);
  const [said, setSaid] = useState<LoopState["said"]>({});
  const say = useCallback<LoopState["say"]>((who, what) => setSaid((was) => (was[who] === what ? was : { ...was, [who]: what })), []);
  const value = useMemo(() => ({ loop, said, say }), [loop, said, say]);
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
