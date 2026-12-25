"use client";

import { useMemo, useState } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { PATH_EVENTS } from "@/lib/storm-path-values";
import type { RadarData } from "./use-radar-data";

export type PanelTab = "reports" | "alerts" | "storms" | "radar" | "chasers";
export interface PanelTabItem {
  value: PanelTab;
  label: string;
  count?: number;
}

/**
 * The panel's tabs. Reports come first, and open first, only when there are reports nearby or a storm; on any other
 * day the page opens on Warnings as it always did. A tab the person picked stays.
 */
export function useRadarTabs(d: RadarData, opening: OpeningModel, picked: PanelTab | null) {
  const t = useT();
  const place = `${d.loc.lat},${d.loc.lon},${d.archiveAt ?? ""}`;
  const busy = d.nearby.length > 0 || (!d.archived && (opening.tracks.length > 0 || opening.trackNote != null));
  const settled = !d.lsr.isLoading && opening.trackStatus !== "loading" && !d.alerts.national.isLoading;
  // Decided once for each place, so the tabs don't trade places while someone reads: only a storm that starts while
  // nobody has picked a tab still moves them.
  const [decided, setDecided] = useState<{ place: string; first: boolean } | null>(null);
  const known = decided?.place === place ? decided : null;
  if (settled && (!known || (!known.first && busy && !picked))) setDecided({ place, first: busy });
  // Under a storm warning it ends up on Reports: there from the start, instead of changing tabs when the storms arrive.
  const underStorm = !d.archived && opening.lead != null && PATH_EVENTS.has(opening.lead.event);
  const first = known ? known.first : busy || underStorm;

  const { radar, layers } = d;
  const storms = radar.showStormReports || layers.showCells || layers.showTvs || layers.showTropical || layers.showCams;
  const reports = d.nearby.length;
  const warnings = d.alerts.ranked.length;
  const live = d.streams.data?.live.length;
  const items = useMemo(() => {
    const report: PanelTabItem = { value: "reports", label: t("Reports"), count: reports };
    const alerts: PanelTabItem = { value: "alerts", label: t("Warnings"), count: warnings };
    return [
      ...(first ? [report, alerts] : [alerts, report]),
      ...(storms ? [{ value: "storms" as const, label: t("Storms") }] : []),
      { value: "radar" as const, label: t("Layers") },
      // The live streams need the server, which the Android app doesn't have.
      ...(IS_STATIC_BUNDLE ? [] : [{ value: "chasers" as const, label: t("Chasers"), count: live }]),
    ] satisfies PanelTabItem[];
  }, [first, storms, reports, warnings, live, t]);
  const tab: PanelTab = picked && items.some((i) => i.value === picked) ? picked : items[0]!.value;
  return { items, tab };
}
