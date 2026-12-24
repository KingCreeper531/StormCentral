"use client";

import { X } from "lucide-react";
import { useMemo } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { useFollowedArea } from "@/hooks/use-followed-area";
import type { AutoOutlookState } from "@/hooks/use-auto-outlook";
import type { AutoArea } from "@/lib/auto-outlook/types";
import type { ChaserDto } from "@/lib/chasers";
import { CATEGORIES, type PostDto } from "@/lib/community";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { reportTitle } from "@/lib/feeds/storm-parse";
import type { StormReport } from "@/lib/feeds/storm-reports";
import type { TropicalStorm } from "@/lib/feeds/tropical";
import { stormTitle } from "@/lib/feeds/tropical-parse";
import type { Translator } from "@/lib/i18n/core";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { hasTrackedTime } from "@/lib/opening-tracks";
import { placeById } from "@/lib/place-signs";
import { PLACE_KINDS, placeTitle } from "@/lib/place-words";
import type { StormPlace } from "@/lib/places/places";
import { TVS_TITLE } from "@/lib/tvs-marks";
import { ChaserDetail } from "../community/chaser-detail";
import { PostCard } from "../community/post-card";
import { IconButton } from "../ui/button";
import { PanelBoundary } from "../ui/panel-boundary";
import { AlertDetail } from "./alert-detail";
import { AutoOutlookDetail } from "./auto-outlook-detail";
import { AdvisoryDetail, AirportDetail, advisoryTitle } from "./aviation-detail";
import { BuoyDetail } from "./buoy-detail";
import { PlaceDetail } from "./place-detail";
import { StormCellDetail, StormReportDetail } from "./storm-detail";
import { TropicalDetail } from "./tropical-detail";
import type { RadarData } from "./use-radar-data";
import { trueTime } from "@/lib/feeds/true-time";
import { WebcamDetail } from "./webcam-detail";

/** What's selected on the map: a warning, a spotter post, an NWS storm report, a radar cell, a tropical cyclone, a storm chaser (by username), a camera, a buoy, an airport, an aviation advisory or an area of our automatic outlook. */
export type SelectionKind = "alert" | "post" | "lsr" | "cell" | "storm" | "chaser" | "cam" | "buoy" | "airport" | "advisory" | "place" | "auto-outlook";
export interface Selection {
  kind: SelectionKind;
  id: string;
  /** A storm cell that was picked as a radar-detected rotation. */
  rotation?: boolean;
}

/** The selection with the thing itself. */
export type ActiveSelection =
  | { kind: "alert"; id: string; alert: WeatherAlert }
  | { kind: "post"; id: string; post: PostDto }
  | { kind: "lsr"; id: string; report: StormReport }
  | { kind: "cell"; id: string; cell: StormCell; /** It was picked as a rotation, and the newest scan no longer shows one. */ ended: boolean }
  | { kind: "storm"; id: string; storm: TropicalStorm }
  | { kind: "chaser"; id: string; chaser: ChaserDto }
  | { kind: "cam"; id: string; cam: RadarData["camList"][number] }
  | { kind: "buoy"; id: string; buoy: RadarData["buoyList"][number] }
  | { kind: "airport"; id: string }
  | { kind: "place"; id: string; place: StormPlace }
  | { kind: "advisory"; id: string; advisory: RadarData["advisoryList"][number] }
  | { kind: "auto-outlook"; id: string; /** As it's drawn now, null once it isn't. */ area: AutoArea | null; /** Every outline it has had, the newest first. */ had: readonly AutoArea[]; state: AutoOutlookState };

/**
 * A storm cell that no radar lists any more, or that the map stopped showing: the page forgets it, so its details
 * don't open by themselves when a later scan has it again. While the list is on its way nothing is known yet.
 */
export const cellGone = (sel: Selection | null, d: Pick<RadarData, "cells" | "allCells">) =>
  sel?.kind === "cell" && !d.cells.isFetching && !d.allCells.some((c) => c.id === sel.id);

/** Null when it's gone (a warning that ended, an overlay that was switched off). */
export function useActiveSelection(sel: Selection | null, d: RadarData): ActiveSelection | null {
  const followed = useFollowedArea(sel?.kind === "auto-outlook" ? sel.id : null, d.autoOutlook);
  return useMemo(() => {
    if (!sel) return null;
    const { kind, id } = sel;
    const { layers } = d;
    switch (kind) {
      case "alert": {
        const alert = d.alerts.all.find((a) => a.id === id);
        return alert ? { kind, id, alert } : null;
      }
      case "post": {
        const post = d.posts.find((p) => p.id === id) ?? d.nearPosts.data?.find((p) => p.id === id);
        return post && layers.showReports ? { kind, id, post } : null;
      }
      case "lsr": {
        const report = d.lsrList.find((r) => r.id === id);
        return report ? { kind, id, report } : null;
      }
      case "cell": {
        // A rotation's details stay open when the next scan has the storm without one, on a map of rotations alone too.
        const cell = d.allCells.find((c) => c.id === id);
        return cell && (layers.showCells || cell.tvs || sel.rotation) ? { kind, id, cell, ended: !!sel.rotation && !cell.tvs } : null;
      }
      case "storm": {
        const storm = d.storms.find((s) => s.id === id);
        return storm ? { kind, id, storm } : null;
      }
      case "chaser": {
        const chaser = layers.showChasers ? d.chaserList.find((c) => c.username === id) : undefined;
        return chaser ? { kind, id, chaser } : null;
      }
      case "cam": {
        const cam = layers.showCams ? d.camList.find((c) => c.id === id) : undefined;
        return cam ? { kind, id, cam } : null;
      }
      case "buoy": {
        const buoy = layers.showBuoys ? d.buoyList.find((b) => b.id === id) : undefined;
        return buoy ? { kind, id, buoy } : null;
      }
      // The airport's card loads its own reports, so it stays open after panning its dot out of view.
      case "airport":
        return layers.showAviation ? { kind, id } : null;
      case "place": {
        const place = placeById(id);
        return place && layers.signs.includes(place.kind) ? { kind, id, place } : null;
      }
      case "advisory": {
        const advisory = layers.showAviation ? d.advisoryList.find((a) => a.id === id) : undefined;
        return advisory ? { kind, id, advisory } : null;
      }
      case "auto-outlook": {
        // An open text whose area is gone says so; only the switch takes it away.
        const state = d.autoOutlook;
        return state.status !== "off" ? { kind, id, area: followed.area, had: followed.had, state } : null;
      }
    }
  }, [sel, d, followed.area, followed.had]);
}

/** Its name, for the header it's shown under. */
export function selectionTitle(a: ActiveSelection, t: Translator): string {
  switch (a.kind) {
    case "alert":
      return eventName(t.lang, a.alert.event);
    case "post":
      return t("Spotter report");
    case "lsr":
      return t(reportTitle(a.report.typeText));
    case "cell":
      return t(a.cell.tvs ? TVS_TITLE[a.cell.tvs] : "Radar storm cell");
    case "storm":
      return stormTitle(a.storm.classification, a.storm.name, t);
    case "chaser":
      return t("Storm chaser");
    case "cam":
      return a.cam.name;
    case "buoy":
      return a.buoy.name;
    case "airport":
      return a.id;
    case "place":
      return placeTitle(a.place, t);
    case "advisory":
      return advisoryTitle(a.advisory, t);
    case "auto-outlook":
      return t("Automatic storm outlook");
  }
}

/** The line under it in the phone sheet's strip. Null for a warning: that one says where it is and until when. */
export function selectionLine(a: ActiveSelection, t: Translator): string | null {
  switch (a.kind) {
    case "alert":
      return null;
    case "post": {
      const label = t((CATEGORIES[a.post.category] ?? CATEGORIES.observation).label);
      return a.post.place ? `${label}, ${a.post.place}` : label;
    }
    case "chaser":
      return a.chaser.displayName;
    case "cam":
      return t("Live camera");
    case "buoy":
      return t(a.buoy.kind === "buoy" ? "Buoy {id}" : "Station {id}", { id: a.buoy.id });
    case "airport":
      return t("Airport weather");
    case "auto-outlook":
      return t("Automatic, unofficial");
    case "place":
      return a.place.name ? t(PLACE_KINDS[a.place.kind as keyof typeof PLACE_KINDS].one) : t("Tap for details");
    default:
      return t("Tap for details");
  }
}

/** PostCard draws its own panel; flatten it when it sits inside another surface. */
const EMBED_POST = "[&>article]:rounded-none [&>article]:border-0 [&>article]:bg-transparent";

/**
 * The whole detail of what's selected. With `onClose` it has its own title and close button (the card over the map);
 * without, the header around it has both (the column, the sheet).
 */
export function SelectionDetail({
  active: a,
  data: d,
  opening,
  onFocus,
  onClose,
  className = "p-4",
}: {
  active: ActiveSelection;
  data: RadarData;
  opening: OpeningModel;
  /** Shows another one in its place, on the map too. */
  onFocus?: (kind: SelectionKind, id: string, lon: number, lat: number) => void;
  onClose?: () => void;
  className?: string;
}) {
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
