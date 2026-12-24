"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getJson } from "@/lib/api/http";
import { readAutoOutlook } from "@/lib/auto-outlook/check";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import type { AutoOutlookResponse } from "@/lib/feeds/auto-outlook";
import { useAppStore } from "@/store/app-store";

const NONE: AutoArea[] = [];

/** "unavailable" says nothing about storms, and neither does "ready" without an area. The two are never told in the same words. */
export type AutoOutlookState = { status: "off" | "loading" | "unavailable"; outlook: null; areas: AutoArea[] } | { status: "ready"; outlook: AutoOutlook; areas: AutoArea[] };

/** What may be shown of an answer that came `since` ms ago. */
export function outlookState(enabled: boolean, data: AutoOutlookResponse | undefined, since: number, failed: boolean): AutoOutlookState {
  if (!enabled) return { status: "off", outlook: null, areas: NONE };
  if (data && since < data.leftMs) return { status: "ready", outlook: data, areas: data.areas };
  return { status: data || failed ? "unavailable" : "loading", outlook: null, areas: NONE };
}

/** The automatic storm outlook while its layer is on. `now`: the device's clock, which only counts how long ago the answer came. */
export function useAutoOutlook(enabled: boolean, now: number): AutoOutlookState {
  const hydrated = useAppStore((s) => s.hydrated);
  const { data, dataUpdatedAt, isError, failureCount } = useQuery({
    queryKey: ["auto-outlook"] as const,
    queryFn: async ({ signal }): Promise<AutoOutlookResponse> => {
      const answer = await getJson<AutoOutlookResponse>("/api/auto-outlook", { signal });
      // Checked here too: a page can be older or newer than the server that answers it.
      if (!Number.isFinite(answer?.leftMs)) throw new Error("The automatic outlook can't be read");
      return { ...readAutoOutlook(answer), leftMs: answer.leftMs };
    },
    enabled: hydrated && enabled,
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
  });
  return useMemo(() => outlookState(enabled, data, now - dataUpdatedAt, isError || failureCount > 1), [enabled, data, now, dataUpdatedAt, isError, failureCount]);
}
