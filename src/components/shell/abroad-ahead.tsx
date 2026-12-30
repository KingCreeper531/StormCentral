"use client";

import { useEffect } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { preloadPart } from "@/hooks/use-part";
import { useWorldPlace } from "@/hooks/use-world-warnings";
import { nobodyWarns } from "@/lib/abroad-words";
import { useAppStore } from "@/store/app-store";

export const loadAbroad = () => import("../world/abroad-lead").then((m) => m.AbroadLead);

/** Whether the country's own answer has a warning for the place that leads the page: only then is the code wanted that tells of it (world/abroad-lead). */
export function useAbroadLeads({ opening: { world, kind, example } }: OpeningModel): boolean {
  const loc = useAppStore((s) => s.location);
  const { data } = useWorldPlace(loc, !example && (world || (kind === "unknown" && nobodyWarns(loc))));
  return !!data?.warnings.some((w) => w.leads && !w.near && !w.somewhere);
}

/**
 * Shows nothing: as soon as one leads it has the slim bar's code come (`onLeads`, opening/opening-host) and its words beside
 * that. A page opened scrolled down has no other word of the warning in sight.
 */
export function AbroadAhead({ model, onLeads }: { model: OpeningModel; onLeads: () => void }) {
  const leads = useAbroadLeads(model);
  useEffect(() => {
    if (!leads) return;
    void preloadPart(loadAbroad);
    onLeads();
  }, [leads, onLeads]);
  return null;
}
