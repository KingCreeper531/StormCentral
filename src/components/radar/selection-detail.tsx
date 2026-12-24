"use client";

import { X } from "lucide-react";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { hasTrackedTime } from "@/lib/opening-tracks";
import { ChaserDetail } from "../community/chaser-detail";
import { PostCard } from "../community/post-card";
import { IconButton } from "../ui/button";
import { AlertDetail } from "./alert-detail";
import { AdvisoryDetail, AirportDetail } from "./aviation-detail";
import { BuoyDetail } from "./buoy-detail";
import { PlaceDetail } from "./place-detail";
import type { SelectionDetailProps } from "./radar-selection";
import { StormCellDetail, StormReportDetail } from "./storm-detail";
import { TropicalDetail } from "./tropical-detail";
import { WebcamDetail } from "./webcam-detail";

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
    case "alert":
      return <AlertDetail alert={a.alert} {...common} timeZone={d.warningZone} reports={d.alerts.reportsFor(a.alert)} tracked={hasTrackedTime(a.alert, opening.tracks, opening.lead, loc, now)} />;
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
    case "cell":
      return <StormCellDetail cell={a.cell} ended={a.ended} cells={d.cellList} onSelect={onFocus && ((c) => onFocus("cell", c.id, c.lon, c.lat))} location={loc} {...common} />;
    case "storm":
      return <TropicalDetail storm={a.storm} timeZone={timeZone} onClose={onClose} className={className} />;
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
  }
}
