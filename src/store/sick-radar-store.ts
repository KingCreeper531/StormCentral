import { useEffect } from "react";
import { create } from "zustand";

/** What was found out about radars that show the ground (hooks/use-sick-radar.ts), for those who don't look themselves. */
export const useSickNow = create<{
  /** One radar's scans that do. `now`: the newest one anybody has looked at is such a scan, and there's no estimate of the next hour. */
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
