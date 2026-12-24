"use client";

import { useAirStore } from "@/store/air-store";
import { useLoop } from "../radar/loop-context";

/** One scan back or on, round and round; the loop stops on it. */
export function useStepScan(): (by: 1 | -1) => void {
  const { frames, index } = useLoop().loop;
  return (by) => {
    const f = frames[(index + by + frames.length) % Math.max(1, frames.length)];
    if (f) useAirStore.getState().showScan(f.time);
  };
}
