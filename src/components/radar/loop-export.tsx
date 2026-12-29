"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useFormat } from "@/hooks/use-format";
import { floodClipNote } from "@/lib/flood-zones/clip-note";
import { getFloodView } from "@/lib/flood-zones/shown";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { tvsClipNote } from "@/lib/radar/clip-note";
import type { FrameSays } from "@/lib/radar/export-loop";
import type { RadarFrame } from "@/lib/radar/frames";
import { FAMILIES } from "@/lib/radar/products";
import { SCAN_NOTE_ZOOM, spotWords } from "@/lib/radar/scan-words";
import { GROUND_YEARS } from "@/lib/radar/sharp-ground";
import { tvsCells } from "@/lib/tvs-marks";
import { frameOnScreen, useOwnMap } from "@/store/own-map-store";
import { ExportLoopDialog, type ExportLoopProps } from "./export-loop-dialog";
import { groundInView } from "./ground-note";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

/** Our own radar map's scans come from NOAA itself, and the map under it from where all the others do. */
const OWN_MAP_CREDIT = "Storm Central · NEXRAD via NOAA and Iowa Environmental Mesonet";

/**
 * What a frame that's on the map right now is called in a clip: "NEXRAD mosaic, reflectivity", "KTLX velocity". One
 * loop can have both our own map and NOAA's in it: older frames and the next hour's are NOAA's.
 */
export function frameSays(f: RadarFrame, product: Pick<RadarData["product"], "site" | "family">, t: Translator): FrameSays {
  const own = useOwnMap.getState();
  const { time, approximate } = frameOnScreen(f, own);
  if (!f.forecast && own.state === "shown") return { title: t("Our own radar map (Experiment)"), credit: OWN_MAP_CREDIT, time, approximate };
  if (!f.forecast && own.state === "partly") return { title: t("NOAA's map, partly our own (Experiment)"), credit: OWN_MAP_CREDIT, time, approximate };
  const name = t(FAMILIES[product.family].label).toLowerCase();
  return { title: product.site ? `${product.site.icao} ${name}` : t("NEXRAD mosaic, {product}", { product: name }), time, approximate };
}

export interface LoopExportProps {
  data: RadarData;
  map: MlMap | null;
  open: boolean;
  onClose: () => void;
  /** Broadcast mode's graphics, over every frame. */
  overlay?: ExportLoopProps["overlay"];
  playsTo?: ExportLoopProps["playsTo"];
}

/** The dialog with what this page's loop says in a clip. Its code comes when somebody opens it (./on-demand). */
export function LoopExport({ data: d, map, open, onClose, overlay, playsTo }: LoopExportProps) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
  // Broadcast mode writes it beside the triangle.
  const note = () => {
    const view = map?.getBounds();
    const seen = d.layers.showTvs && !overlay && view ? tvsCells(d.cellList).filter((c) => view.contains([c.lon, c.lat])) : [];
    const rotation = tvsClipNote(seen.map((c) => c.time), d.timeZone, t);
    const streets = !overlay && (map?.getZoom() ?? 0) >= SCAN_NOTE_ZOOM;
    const notes = [...(rotation ? [rotation] : []), ...(streets ? [spotWords({ time: d.now }, d.product.isSite || useOwnMap.getState().state === "shown", fmt.distanceKm, t)] : []), ...(d.autoOutlook.areas.length && !overlay ? [t("Automatic storm outlook areas are Storm Central's own, unofficial")] : []), ...(overlay ? [] : [...floodClipNote(d.layers.showFlood ? getFloodView() : null, t), ...(groundInView(d) ? [`${t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)} (USGS)`] : [])])];
    return notes.join("\n") || undefined;
  };
  return <ExportLoopDialog open={open} onClose={onClose} map={map} loop={loop} playsTo={playsTo} speed={d.radar.speed} shows={(f) => frameSays(f, d.product, t)} subtitle={d.placeName} note={note} timeZone={d.timeZone} overlay={overlay} />;
}
