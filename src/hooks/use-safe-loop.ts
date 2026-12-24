"use client";

import { useEffect, useMemo } from "react";
import type { ProductFamily } from "@/lib/radar/products";
import { recolorAhead, safeFrames } from "@/lib/radar/recolor-client";
import type { RadarLoop } from "./use-radar-loop";
import { useSafeColors } from "./use-safe-colors";

/**
 * The loop for the map, in the colours the person chose: its own frames, and other areas' beside them (Alaska's next to
 * the lower 48). `keep`: as it comes (on air, where others watch).
 */
export function useSafeLoop(loop: RadarLoop, family: ProductFamily, keep = false): RadarLoop {
  const safe = useSafeColors() && !keep;
  const { drawn, beside, offline } = loop;
  // Once the radar is up and has had the connection to itself.
  const up = !safe && !keep && !offline && loop.frames.length > 0;
  useEffect(() => {
    if (!up) return;
    const id = setTimeout(recolorAhead, 6_000);
    return () => clearTimeout(id);
  }, [up]);
  const own = useMemo(() => (safe && family === "reflectivity" ? { ...drawn, frames: safeFrames(drawn.frames) } : drawn), [safe, family, drawn]);
  // The mosaics are reflectivity always.
  const others = useMemo(() => (safe ? beside.map((b) => ({ ...b, frames: safeFrames(b.frames) })) : beside), [safe, beside]);
  return useMemo(() => ({ ...loop, drawn: own, beside: others }), [loop, own, others]);
}
