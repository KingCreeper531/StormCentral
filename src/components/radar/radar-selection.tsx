"use client";

import { useMemo } from "react";
import { useDialogPart } from "@/hooks/use-dialog-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { usePart } from "@/hooks/use-part";
import type { WeatherAlert } from "@/lib/api/types";
import { useFollowedArea } from "@/hooks/use-followed-area";
import type { AutoOutlookState } from "@/hooks/use-auto-outlook";
import type { AutoArea } from "@/lib/auto-outlook/types";
import type { ChaserDto } from "@/lib/chasers";
import type { PostDto } from "@/lib/community";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { reportTitle } from "@/lib/feeds/report-words";
import type { StormReport } from "@/lib/feeds/storm-reports";
import type { TropicalStorm } from "@/lib/feeds/tropical";
import type { Translator } from "@/lib/i18n/core";
import { withRiver } from "@/lib/flood-part";
import { alertName } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { placeById } from "@/lib/place-signs";
import { signOf } from "@/lib/place-words";
import { PLACE_KINDS, placeTitle } from "@/lib/place-words";
import type { StormPlace } from "@/lib/places/places";
import { TVS_TITLE } from "@/lib/tvs-marks";
import { PartFailed } from "../ui/part-failed";
import { Skeleton } from "../ui/misc";
import type { RadarData } from "./use-radar-data";

const loadBody = () => import("./selection-detail").then((m) => m.SelectionBody);

/** Names that a page's first load goes without: they come with the details (./selection-detail). Until then a shorter one stands there. */
interface Names {
  storm: (s: TropicalStorm, t: Translator) => string;
  advisory: (a: RadarData["advisoryList"][number], t: Translator) => string;
  saw: (p: PostDto, t: Translator) => string;
}
let names: Names | undefined;
export const knowNames = (known: Names) => void (names = known);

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
  // Where something can be picked, the code of its details is there before the first tap counts. Not while the map starts.
  // (Whoever calls this is drawn again when it comes, and with it the names.)
  useDialogPart(loadBody, !!sel);
  const followed = useFollowedArea(sel?.kind === "auto-outlook" ? sel.id : null, d.autoOutlook);
  return useMemo(() => {
    if (!sel) return null;
    const { kind, id } = sel;
    const { layers } = d;
    switch (kind) {
      case "alert": {
        // One from the list of all may be of a kind the map doesn't draw.
        const alert = [...d.alerts.all, ...d.alerts.listed].find((a) => a.id === id);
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
        return place && layers.placeSigns.includes(signOf(place.kind)) ? { kind, id, place } : null;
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
      return withRiver(alertName(t.lang, a.alert), a.alert, t);
    case "post":
      return t("Spotter report");
    case "lsr":
      return t(reportTitle(a.report.typeText));
    case "cell":
      return t(a.cell.tvs ? TVS_TITLE[a.cell.tvs] : "Radar storm cell");
    case "storm":
      return names?.storm(a.storm, t) ?? a.storm.name;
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
      return names?.advisory(a.advisory, t) ?? t("Aviation weather");
    case "auto-outlook":
      return t("Automatic storm outlook");
  }
}

/** The line under it in the phone sheet's strip. Null for a warning: that one says where it is and until when. */
export function selectionLine(a: ActiveSelection, t: Translator): string | null {
  switch (a.kind) {
    case "alert":
      return null;
    case "post":
      return [names?.saw(a.post, t), a.post.place].filter(Boolean).join(", ");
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

export interface SelectionDetailProps {
  active: ActiveSelection;
  data: RadarData;
  opening: OpeningModel;
  /** Shows another one in its place, on the map too. */
  onFocus?: (kind: SelectionKind, id: string, lon: number, lat: number) => void;
  onClose?: () => void;
  className?: string;
}

/**
 * The whole detail of what's selected (./selection-detail). With `onClose` it has its own title and close button (the
 * card over the map); without, the header around it has both (the column, the sheet).
 */
export function SelectionDetail(props: SelectionDetailProps) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(loadBody);
  if (Part) return <Part {...props} />;
  if (failed) return <PartFailed text={t("This couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} className="min-h-40" />;
  return (
    <div className={props.className ?? "p-4"}>
      <Skeleton className="h-40" />
    </div>
  );
}
