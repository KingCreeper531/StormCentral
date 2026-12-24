"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getJson } from "@/lib/api/http";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import { currentAreas } from "@/lib/auto-outlook/words";
import { useAppStore } from "@/store/app-store";

const NONE: AutoArea[] = [];

/** The automatic storm outlook and its areas that may be shown at `now`: none when its data is old, whatever the reason. */
export function useAutoOutlook(enabled: boolean, now: number) {
  const hydrated = useAppStore((s) => s.hydrated);
  const { data } = useQuery({
    queryKey: ["auto-outlook"] as const,
    queryFn: ({ signal }) => getJson<AutoOutlook>("/api/auto-outlook", { signal }),
    enabled: hydrated && enabled,
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
  });
  return useMemo(() => {
    const areas = enabled && data ? currentAreas(data, now) : NONE;
    return { outlook: enabled && data ? data : null, areas: areas.length ? areas : NONE };
  }, [enabled, data, now]);
}
