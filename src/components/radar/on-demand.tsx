"use client";

import type { Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { FAMILIES } from "@/lib/radar/products";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { Button, IconButton } from "../ui/button";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

const exportDialog = () => import("./export-loop-dialog").then((m) => m.ExportLoopDialog);
const broadcastStage = () => import("../broadcast/broadcast-stage").then((m) => m.BroadcastStage);

/**
 * A part of the page most visits never open: its code loads the first time it's wanted. Unlike next/dynamic, a load
 * that fails (no connection) doesn't take the page down and can be tried again.
 */
function usePart<P>(load: () => Promise<React.ComponentType<P>>, wanted: boolean) {
  const [part, setPart] = useState<{ Part: React.ComponentType<P> } | null>(null);
  const [failed, setFailed] = useState(false);
  const missing = wanted && !part && !failed;
  useEffect(() => {
    if (!missing) return;
    let on = true;
    load().then(
      (Part) => on && setPart({ Part }),
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
  }, [missing, load]);
  const retry = useCallback(() => setFailed(false), []);
  return { Part: part?.Part, failed: failed && wanted, retry };
}

function LoadFailed({ onRetry, onClose }: { onRetry: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <div {...MAP_OVERLAY} role="alert" className="on-frame map-card absolute top-20 left-1/2 z-50 flex w-[min(360px,calc(100%-24px))] -translate-x-1/2 items-center gap-2 py-2 pr-1.5 pl-3.5">
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{t("This couldn't be loaded. Check your connection.")}</p>
      <Button size="sm" onClick={onRetry}>
        {t("Try again")}
      </Button>
      <IconButton label={t("Close")} onClick={onClose}>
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
export function LoopExport({ data: d, map, open, onClose }: { data: RadarData; map: MlMap | null; open: boolean; onClose: () => void }) {
  const { loop } = useLoop();
  const title = useLoopTitle(d);
  const { Part, failed, retry } = usePart(exportDialog, open);
  const close = () => {
    retry();
    onClose();
  };
  if (failed) return <LoadFailed onRetry={retry} onClose={close} />;
  return Part ? <Part open={open} onClose={onClose} map={map} loop={loop} speed={d.radar.speed} title={title} subtitle={d.placeName} timeZone={d.timeZone} /> : null;
}

/** The on-air graphics and controls. */
export function OnAir({ data: d, map, activeAlert, onExit, extra, layers }: { data: RadarData; map: MlMap | null; activeAlert: WeatherAlert | undefined; onExit: () => void; extra: React.ReactNode; layers: React.ReactNode }) {
  const { loop } = useLoop();
  const title = useLoopTitle(d);
  const { Part, failed, retry } = usePart(broadcastStage, true);
  if (failed) return <LoadFailed onRetry={retry} onClose={onExit} />;
  return Part ? <Part map={map} loop={loop} speed={d.radar.speed} activeAlert={activeAlert} title={title} placeName={d.placeName} timeZone={d.timeZone} onExit={onExit} extra={extra} layers={layers} /> : null;
}
