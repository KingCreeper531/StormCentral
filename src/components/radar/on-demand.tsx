"use client";

import type { Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { floodClipNote } from "@/lib/flood-zones/clip-note";
import { getFloodView } from "@/lib/flood-zones/view";
import { useFormat } from "@/hooks/use-format";
import { SCAN_NOTE_ZOOM, spotWords } from "@/lib/radar/scan-words";
import { GROUND_YEARS } from "@/lib/radar/sharp-ground";
import { tvsClipNote } from "@/lib/radar/clip-note";
import { FAMILIES } from "@/lib/radar/products";
import { tvsCells } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { Button, IconButton } from "../ui/button";
import type { ExportLoopProps } from "./export-loop-dialog";
import { groundInView } from "./ground-note";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

// Parts of the page most visits never open: their code loads the first time they're wanted.
const exportDialog = () => import("./export-loop-dialog").then((m) => m.ExportLoopDialog);

function LoadFailed({ gone, onRetry, onClose, className }: { /** The page is from an older version whose files the server no longer has. */ gone: boolean; onRetry: () => void; onClose: () => void; className?: string }) {
  const t = useT();
  // The button that asked for it has the focus again before this goes, so whatever opens next can give it back there.
  const [from] = useState(() => document.activeElement);
  const back = (then: () => void) => () => {
    if (from instanceof HTMLElement) from.focus({ preventScroll: true });
    then();
  };
  return (
    <div {...MAP_OVERLAY} role="alert" className={cn("on-frame map-card absolute left-1/2 z-50 flex w-[min(360px,calc(100%-24px))] -translate-x-1/2 items-center gap-2 py-2 pr-1.5 pl-3.5", className)}>
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{gone ? t("There's a new version of Storm Central. Reload the page to go on.") : t("This couldn't be loaded. Check your connection.")}</p>
      <Button size="sm" onClick={gone ? () => window.location.reload() : back(onRetry)}>
        {gone ? t("Reload") : t("Try again")}
      </Button>
      <IconButton label={t("Close")} onClick={back(onClose)}>
        <X className="size-4" aria-hidden />
      </IconButton>
    </div>
  );
}

/** What the loop is called in exports and on air: "NEXRAD mosaic, reflectivity", "KTLX velocity". */
function useLoopTitle({ product }: RadarData) {
  const t = useT();
  const name = t(FAMILIES[product.family].label).toLowerCase();
  return product.site ? `${product.site.icao} ${name}` : t("NEXRAD mosaic, {product}", { product: name });
}

/** The dialog that turns the loop into a video or GIF. */
export function LoopExport({
  data: d,
  map,
  open,
  onClose,
  noteClass,
  overlay,
}: {
  data: RadarData;
  map: MlMap | null;
  open: boolean;
  onClose: () => void;
  /** Where the note goes when it can't be loaded. */
  noteClass?: string;
  /** Broadcast mode's graphics, over every frame. */
  overlay?: ExportLoopProps["overlay"];
}) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
  const title = useLoopTitle(d);
  const { Part, failed, gone, retry } = usePart(exportDialog, open);
  const close = () => {
    retry();
    onClose();
  };
  // Broadcast mode writes it beside the triangle.
  const note = () => {
    const view = map?.getBounds();
    const seen = d.layers.showTvs && !overlay && view ? tvsCells(d.cellList).filter((c) => view.contains([c.lon, c.lat])) : [];
    const rotation = tvsClipNote(seen.map((c) => c.time), d.timeZone, t);
    const streets = !overlay && (map?.getZoom() ?? 0) >= SCAN_NOTE_ZOOM;
    const notes = [...(rotation ? [rotation] : []), ...(streets ? [spotWords({ time: d.now }, d.product.isSite, fmt.distanceKm, t)] : []), ...(d.autoOutlook.areas.length && !overlay ? [t("Automatic storm outlook areas are Storm Central's own, unofficial")] : []), ...(overlay ? [] : [...floodClipNote(d.layers.showFlood ? getFloodView() : null, t), ...(groundInView(d) ? [`${t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)} (USGS)`] : [])])];
    return notes.join("\n") || undefined;
  };
  if (failed) return <LoadFailed gone={gone} onRetry={retry} onClose={close} className={noteClass} />;
  return Part ? <Part open={open} onClose={onClose} map={map} loop={loop} speed={d.radar.speed} title={title} subtitle={d.placeName} note={note} timeZone={d.timeZone} overlay={overlay} /> : null;
}
