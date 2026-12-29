"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getJson } from "@/lib/api/http";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import type { AutoOutlookResponse } from "@/lib/feeds/auto-outlook";
import { useAppStore } from "@/store/app-store";

const NONE: AutoArea[] = [];

/** "unavailable" says nothing about storms, and neither does "ready" without an area. The two are never told in the same words. */
export type AutoOutlookState = { status: "off" | "loading" | "unavailable"; outlook: null; areas: AutoArea[] } | { status: "ready"; outlook: AutoOutlook; areas: AutoArea[] };

/** An answer, and when it came: by the counter that no clock setting moves, and by the clock, which goes on while a device sleeps. */
type Kept = AutoOutlookResponse & { counter: number; clock: number };
const elapsed = (k: Kept) => Math.max(performance.now() - k.counter, Date.now() - k.clock);

/** What may be shown of an answer. `over`: the time the server gave it is up. */
export function outlookState(enabled: boolean, data: AutoOutlookResponse | undefined, over: boolean, failed: boolean): AutoOutlookState {
  if (!enabled) return { status: "off", outlook: null, areas: NONE };
  if (data && !over) return { status: "ready", outlook: data, areas: data.areas };
  return { status: data || failed ? "unavailable" : "loading", outlook: null, areas: NONE };
}

/** The automatic storm outlook while its layer is on, for as long as the server said. */
export function useAutoOutlook(enabled: boolean): AutoOutlookState {
  const hydrated = useAppStore((s) => s.hydrated);
  const { data, isError, failureCount } = useQuery({
    queryKey: ["auto-outlook"] as const,
    queryFn: async ({ signal }): Promise<Kept> => {
      // The check and its list of balloon stations load with the switch, not with Radar.
      const [{ readAutoOutlook }, answer] = await Promise.all([import("@/lib/auto-outlook/check"), getJson<AutoOutlookResponse>("/api/auto-outlook", { signal })]);
      // Checked here too: a page can be older or newer than the server that answers it.
      if (!Number.isFinite(answer?.leftMs)) throw new Error("The automatic outlook can't be read");
      return { ...readAutoOutlook(answer), leftMs: answer.leftMs, counter: performance.now(), clock: Date.now() };
    },
    enabled: hydrated && enabled,
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
  });
  // The answer whose time is up; a newer one is another object.
  const [spent, setSpent] = useState<Kept | null>(null);
  useEffect(() => {
    if (!data || !enabled) return;
    const look = () => elapsed(data) >= data.leftMs && setSpent(data);
    const first = setTimeout(look, 0);
    const timer = setInterval(look, 15_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [data, enabled]);
  return useMemo(() => outlookState(enabled, data, !!data && spent === data, isError || failureCount > 1), [enabled, data, spent, isError, failureCount]);
}

/** While its layer is on: tells the page (`onState`) what may be shown. Until it does, and once it's gone, the page says it's loading or off (radar/use-radar-data). */
export function AutoOutlookFeed({ onState }: { onState: (state: AutoOutlookState | null) => void }) {
  const state = useAutoOutlook(true);
  useEffect(() => onState(state), [onState, state]);
  useEffect(() => () => onState(null), [onState]);
  return null;
}
