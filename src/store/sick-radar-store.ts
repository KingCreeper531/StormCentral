import { useEffect } from "react";
import { create } from "zustand";
import type { Ground } from "@/hooks/use-sick-radar";

/** What was found out about radars that show the ground (hooks/use-sick-radar.ts), for those who don't look themselves. */
export const useSickNow = create<{
  /** One radar. `now`: the newest scan anybody has looked at is such a one, and there's no estimate of the next hour. `scans`: those no estimate may be made from. */
  radar: { icao: string; now: boolean; scans: ReadonlySet<number> } | null;
  /** How many pictures on air have such a scan on screen. Their viewers aren't told in words, the person at the controls is. */
  onAir: number;
  /** The same of pictures whose radar is well again, with older scans of that kind in the loop. */
  onAirPast: number;
}>(() => ({ radar: null, onAir: 0, onAirPast: 0 }));

/** What the person at the controls is told of them. */
export const groundOnAir = (s: { onAir: number; onAirPast: number }): Ground => (s.onAir > 0 ? "now" : s.onAirPast > 0 ? "past" : null);

/** Says so of a picture on air for as long as it's true. */
export function useSickOnAir(sick: Ground) {
  useEffect(() => {
    if (!sick) return;
    const add = (n: number) => useSickNow.setState((s) => (sick === "now" ? { onAir: s.onAir + n } : { onAirPast: s.onAirPast + n }));
    add(1);
    return () => add(-1);
  }, [sick]);
}
