import { useEffect } from "react";
import { create } from "zustand";

/** What was found out about radars that show the ground (hooks/use-sick-radar.ts), for those who don't look themselves. */
export const useSickNow = create<{
  /** One radar. `now`: the newest scan anybody has looked at is such a one, and there's no estimate of the next hour. `scans`: those no estimate may be made from. */
  radar: { icao: string; now: boolean; scans: ReadonlySet<number> } | null;
  /** How many pictures on air have such a scan on screen. Their viewers aren't told in words, the person at the controls is. */
  onAir: number;
}>(() => ({ radar: null, onAir: 0 }));

/** Says so of a picture on air for as long as it's true. */
export function useSickOnAir(sick: boolean) {
  useEffect(() => {
    if (!sick) return;
    useSickNow.setState((s) => ({ onAir: s.onAir + 1 }));
    return () => useSickNow.setState((s) => ({ onAir: s.onAir - 1 }));
  }, [sick]);
}
