"use client";

import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { calmMap, type CalmMap } from "@/lib/radar/calm";
import type { Opening } from "@/lib/opening";
import type { RadarSettings } from "@/store/app-store";

/** "Show all" is pressed. For the visit, so another page and back doesn't put things away again. */
const useShowAll = create<{ all: boolean }>(() => ({ all: false }));

/** What the "Layers" switches decide about the map: someone who turns one on wants to see it. */
export const layersOf = (r: RadarSettings) => JSON.stringify(Object.entries(r).filter(([k]) => /^show|^(satellite|snow|modelField|placeSigns|alertKinds)$/.test(k)));

/**
 * Radar's map under a red warning for the place (lib/radar/calm): `calm` says what stays on it, null when all of it
 * does. `toggle` is "Show all" and "Show less", null when there's nothing to choose. It stays pressed until the red
 * warning is over.
 */
export function useCalmMap(opening: Opening, radar: RadarSettings, on: boolean): { calm: CalmMap | null; all: boolean; toggle: (() => void) | null } {
  const all = useShowAll((s) => s.all);
  const { alerts, kind, example } = opening;
  const less = useMemo(() => (on && !example ? calmMap(alerts) : null), [on, example, alerts]);
  const known = kind !== "checking" && kind !== "unknown";
  const red = !!less;
  useEffect(() => {
    if (on && known && !red) useShowAll.setState({ all: false });
  }, [on, known, red]);
  const layers = layersOf(radar);
  const before = useRef(layers);
  useEffect(() => {
    if (before.current === layers) return;
    before.current = layers;
    if (red) useShowAll.setState({ all: true });
  }, [layers, red]);
  return { calm: all ? null : less, all, toggle: less && (() => useShowAll.setState({ all: !all })) };
}
