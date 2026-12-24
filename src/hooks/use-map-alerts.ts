"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { WeatherAlert } from "@/lib/api/types";
import { alertsUnknown, hazardsIncomplete, inEffect, inEffectAt, visibleHazards } from "@/lib/alerts";
import { useAppStore } from "@/store/app-store";
import { spotterAlert } from "@/lib/warngen/alerts";
import { useArchivedAlerts, useHazards, useNationalAlerts, useSpotterWarnings } from "./queries";
import { useLasting } from "./use-lasting";
import { useNow } from "./use-now";

const NONE: WeatherAlert[] = [];

/**
 * The polygons every radar map draws: NWS storm-based warnings, plus the
 * hazard-map products (watches, advisories, statements, marine, SPC/WPC
 * discussions, other countries' warnings) picked in the radar settings,
 * plus the spotter network's own unofficial warnings for signed-in members.
 * `all` is ordered hazards first, so storm-based warnings paint on top.
 * `warnings` are the storm-based ones still in effect; `warningsFailed` says
 * they couldn't be loaded (or are old), so an empty list proves nothing.
 * `shown` says whether the caller draws them at all, when that isn't the
 * radar page's own switch (Professional mode's panels have theirs).
 */
export function useMapAlerts(shown?: boolean) {
  const { showWarnings: onRadar, alertKinds, intlAlerts, showSpotter } = useAppStore(
    useShallow((s) => ({ showWarnings: s.radar.showWarnings, alertKinds: s.radar.alertKinds, intlAlerts: s.radar.intlAlerts, showSpotter: s.radar.showSpotterWarnings })),
  );
  const showWarnings = shown ?? onRadar;
  // Looking back at the radar archive: the warnings in effect then, and nothing else.
  const archiveAt = useAppStore((s) => s.archiveAt);
  const archived = useArchivedAlerts(archiveAt);
  const live = useNationalAlerts(archiveAt == null);
  const national = archiveAt != null ? archived : live;
  const liveNow = useNow(60_000);
  const now = archiveAt ?? liveNow;
  const warnings = useMemo(() => inEffectAt(national.data?.alerts ?? NONE, archiveAt, liveNow), [national.data, archiveAt, liveNow]);
  const warningsFailed = archiveAt != null ? archived.isError && !archived.data : alertsUnknown(live, liveNow);
  const hazardsOn = archiveAt == null && showWarnings && (alertKinds.length > 0 || intlAlerts);
  const hazardsQ = useHazards(hazardsOn, alertKinds.length > 0);
  const hazards = useMemo(
    () => (hazardsOn ? visibleHazards(inEffect(hazardsQ.data?.alerts ?? NONE, now), warnings, alertKinds, intlAlerts) : NONE),
    [hazardsQ.data, warnings, now, hazardsOn, alertKinds, intlAlerts],
  );
  // The first load usually takes a few seconds: only a longer one is worth a word.
  const slowStart = useLasting(hazardsOn && hazardsQ.waiting, 8_000);
  const hazardsFailed = hazardsOn && (slowStart || hazardsIncomplete(hazardsQ, liveNow));
  const spotterQ = useSpotterWarnings(showSpotter && archiveAt == null);
  const spotter = useMemo(
    () => (showSpotter && archiveAt == null ? (spotterQ.data?.warnings ?? []).filter((w) => w.status === "active").map((w) => spotterAlert(w)) : []),
    [spotterQ.data, showSpotter, archiveAt],
  );
  const all = useMemo(() => [...hazards, ...spotter, ...warnings], [hazards, spotter, warnings]);
  return { national, warnings, warningsFailed, hazards, hazardsFailed, spotter, all };
}
