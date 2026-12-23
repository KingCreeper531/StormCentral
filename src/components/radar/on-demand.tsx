"use client";

import type { Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { FAMILIES } from "@/lib/radar/products";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { Button, IconButton } from "../ui/button";
import type { ExportLoopProps } from "./export-loop-dialog";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

// Parts of the page most visits never open: their code loads the first time they're wanted.
const exportDialog = () => import("./export-loop-dialog").then((m) => m.ExportLoopDialog);
const broadcastStage = () => import("../broadcast/broadcast-stage").then((m) => m.BroadcastStage);

function LoadFailed({ onRetry, onClose, className }: { onRetry: () => void; onClose: () => void; className?: string }) {
  const t = useT();
  // The button that asked for it has the focus again before this goes, so whatever opens next can give it back there.
  const [from] = useState(() => document.activeElement);
  const back = (then: () => void) => () => {
    if (from instanceof HTMLElement) from.focus({ preventScroll: true });
    then();
  };
  return (
    <div {...MAP_OVERLAY} role="alert" className={cn("on-frame map-card absolute left-1/2 z-50 flex w-[min(360px,calc(100%-24px))] -translate-x-1/2 items-center gap-2 py-2 pr-1.5 pl-3.5", className)}>
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{t("This couldn't be loaded. Check your connection.")}</p>
      <Button size="sm" onClick={back(onRetry)}>
        {t("Try again")}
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
  const { loop } = useLoop();
  const title = useLoopTitle(d);
  const { Part, failed, retry } = usePart(exportDialog, open);
  const close = () => {
    retry();
    onClose();
  };
  if (failed) return <LoadFailed onRetry={retry} onClose={close} className={noteClass} />;
  return Part ? <Part open={open} onClose={onClose} map={map} loop={loop} speed={d.radar.speed} title={title} subtitle={d.placeName} timeZone={d.timeZone} overlay={overlay} /> : null;
}

/** The on-air graphics and controls. */
export function OnAir({ data: d, map, openingZoom, onExit, extra, layers }: { data: RadarData; map: MlMap | null; openingZoom: number; onExit: () => void; extra: React.ReactNode; layers: React.ReactNode }) {
  const { loop } = useLoop();
  const title = useLoopTitle(d);
  const { Part, failed, retry } = usePart(broadcastStage, true);
  if (failed) return <LoadFailed onRetry={retry} onClose={onExit} className="bottom-6" />;
  return Part ? <Part data={d} map={map} loop={loop} title={title} openingZoom={openingZoom} onExit={onExit} extra={extra} layers={layers} /> : null;
}
