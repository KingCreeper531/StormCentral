"use client";

import { useEffect } from "react";
import { useSurge } from "@/hooks/use-surge";
import { showSurge } from "@/lib/surge/on-map";
import type { SurgeMap } from "@/lib/surge/when";
import { mapAlive, SLOTS, useMapContext } from "../map-context";

/** How high the sea may stand above the ground (lib/surge), over the radar and under every warning and sign. */
export function SurgeLayer({ kind }: { kind: SurgeMap }) {
  const { map } = useMapContext();
  const { source } = useSurge(kind);
  useEffect(() => {
    if (!source || !mapAlive(map)) return;
    return showSurge(map, source, { before: SLOTS.flood, alive: () => mapAlive(map) });
  }, [map, source]);
  return null;
}
