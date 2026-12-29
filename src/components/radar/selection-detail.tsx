"use client";

import { X } from "lucide-react";
import { CATEGORIES } from "@/lib/community";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { stormTitle } from "@/lib/feeds/tropical-parse";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { hasTrackedTime } from "@/lib/opening-tracks";
import { atStorm, warnedAt } from "@/lib/storm-course";
import { cn } from "@/lib/utils";
import { cellOnlyRain } from "@/lib/storms-near";
import { paleOnes } from "@/lib/tvs-warned";
import { whereToLook } from "@/lib/where-to-look";
import { ChaserDetail } from "../community/chaser-detail";
import { PostCard } from "../community/post-card";
import { IconButton } from "../ui/button";
import { PanelBoundary } from "../ui/panel-boundary";
import { AlertDetail } from "./alert-detail";
import { AutoOutlookDetail } from "./auto-outlook-detail";
import { AdvisoryDetail, AirportDetail } from "./aviation-detail";
import { advisoryTitle } from "./aviation-words";
import { BuoyDetail } from "./buoy-detail";
import { LoopStands } from "./loop-stands";
import { PlaceDetail } from "./place-detail";
import { knowNames, type SelectionDetailProps } from "./radar-selection";
import { SeeIn3d } from "./see-in-3d";
import { StormCellDetail, StormReportDetail } from "./storm-detail";
import { TropicalDetail } from "./tropical-detail";
import { WebcamDetail } from "./webcam-detail";

knowNames({
  storm: (s, t) => stormTitle(s.classification, s.name, t),
  advisory: advisoryTitle,
  saw: (p, t) => t((CATEGORIES[p.category] ?? CATEGORIES.observation).label),
});

/** PostCard draws its own panel; flatten it when it sits inside another surface. */
const EMBED_POST = "[&>article]:rounded-none [&>article]:border-0 [&>article]:bg-transparent";

/**
 * The whole detail of what's selected. With `onClose` it has its own title and close button (the card over the map);
 * without, the header around it has both (the column, the sheet).
 */
export function SelectionBody({
  active: a,
  data: d,
  opening,
  onFocus,
  onClose,
  className = "p-4",
}: SelectionDetailProps) {
  const t = useT();
  const { now, timeZone, loc } = d;
  const hideTitle = !onClose;
  const common = { now, timeZone, hideTitle, onClose, className };
  switch (a.kind) {
    case "alert": {
      const reports = d.alerts.reportsFor(a.alert);
      return (
        <>
          {!d.archived && <LoopStands />}
          <AlertDetail alert={a.alert} {...common} timeZone={d.warningZone} reports={reports.reports.length || d.none.lsr ? reports : undefined} own={d.alerts.ranked.some((r) => r.inside && r.alert.id === a.alert.id)} tracked={hasTrackedTime(a.alert, opening.tracks, opening.lead, loc, now)} />
        </>
      );
    }
    case "post":
      return (
        <>
          {onClose && (
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-surface-1 py-1.5 pr-1.5 pl-4">
              <h3 className="text-sm font-semibold text-ink">{t("Spotter report")}</h3>
              <IconButton label={t("Close report")} size="sm" onClick={onClose}>
                <X className="size-4" aria-hidden />
              </IconButton>
            </div>
          )}
          <div className={EMBED_POST}>
            <PostCard post={a.post} now={now} />
          </div>
        </>
      );
    case "lsr":
      return <StormReportDetail report={a.report} {...common} />;
    case "cell": {
      const known = !(d.alerts.warningsFailed || d.alerts.warningsLoading);
      // As its triangle on the map (./map-basics).
      const drawn = (cells: readonly StormCell[]) => paleOnes(cells, d.alerts.all, [...d.lsrList, ...d.posts], { lines: opening.tracks, lead: opening.opening?.storm }, d.cells.data?.updated, now);
      const warned = warnedAt(d.alerts.ranked, d.archived || known);
      // Not in the archive: that sky is gone. All storms, drawn or not: one may be overhead whose radar has stopped sending.
      const look = whereToLook(a.cell, { cells: d.allCells, near: d.alerts.ranked, known: known && !d.archived && !d.alerts.warningsOld, place: loc, now }, t);
      return (
        <>
          <LoopStands />
          <StormCellDetail look={look} soft={cellOnlyRain(loc, d.alerts.holding, now, warned)(a.cell)} cell={drawn([a.cell])[0]!} ended={a.ended} cells={drawn(d.cellList)} warned={warned} at={atStorm(a.cell, d.alerts.holding, now, known)} onSelect={onFocus && ((c) => onFocus("cell", c.id, c.lon, c.lat))} location={loc} more={!d.archived && <SeeIn3d cell={a.cell} />} {...common} />
        </>
      );
    }
    case "storm":
      return <TropicalDetail storm={a.storm} now={now} timeZone={timeZone} onClose={onClose} className={className} />;
    case "chaser":
      return <ChaserDetail chaser={a.chaser} live={d.liveOf(a.chaser)} fetchedAt={trueTime(d.chasers.dataUpdatedAt)} now={now} onClose={onClose} className={className} />;
    case "cam":
      return <WebcamDetail cam={a.cam} location={loc} now={now} hideTitle={hideTitle} onClose={onClose} className={className} />;
    case "buoy":
      return <BuoyDetail buoy={a.buoy} location={loc} {...common} />;
    case "airport":
      return <AirportDetail id={a.id} {...common} />;
    case "place":
      return <PlaceDetail place={a.place} hideTitle={hideTitle} onClose={onClose} className={className} />;
    case "advisory":
      return <AdvisoryDetail advisory={a.advisory} {...common} />;
    case "auto-outlook":
      return (
        <PanelBoundary name="auto-outlook-detail" resetKey={a.id} fallback={() => <p className={cn("text-sm leading-6 text-ink", className)}>{t("Not available right now.")}</p>}>
          <AutoOutlookDetail
            openId={a.id}
            area={a.area}
            had={a.had}
            state={a.state}
            alerts={d.alerts.all}
            alertsFailed={d.alerts.warningsFailed}
            onAlert={
              onFocus &&
              ((x) => {
                const [lon, lat] = (x.geometry?.type === "MultiPolygon" ? x.geometry.coordinates[0]?.[0]?.[0] : x.geometry?.coordinates[0]?.[0]) ?? [];
                if (lon != null && lat != null) onFocus("alert", x.id, lon, lat);
              })
            }
            {...common}
          />
        </PanelBoundary>
      );
  }
}
