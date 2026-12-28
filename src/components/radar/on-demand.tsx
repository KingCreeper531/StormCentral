"use client";

import type { Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { AskedFrom } from "@/hooks/use-panel-focus";
import { usePart } from "@/hooks/use-part";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { floodClipNote } from "@/lib/flood-zones/clip-note";
import { getFloodView } from "@/lib/flood-zones/shown";
import { useFormat } from "@/hooks/use-format";
import { SCAN_NOTE_ZOOM, spotWords } from "@/lib/radar/scan-words";
import { GROUND_YEARS } from "@/lib/radar/sharp-ground";
import { tvsClipNote } from "@/lib/radar/clip-note";
import { FAMILIES } from "@/lib/radar/products";
import { tvsCells } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import type { RadarFrame } from "@/lib/radar/frames";
import type { FrameSays } from "@/lib/radar/export-loop";
import { frameOnScreen, useOwnMap } from "@/store/own-map-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { claimClicks } from "../map/layers/use-layer-click";
import { useMapContext } from "../map/map-context";
import { Button, IconButton } from "../ui/button";
import type { ExportLoopProps } from "./export-loop-dialog";
import { groundInView } from "./ground-note";
import { LayerPart } from "../map/layers/layer-part";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

// Parts of the page most visits never open: their code loads the first time they're wanted.
const colorLine = () => import("./color-hint").then((m) => m.ColorLine);
const measureTool = () => import("../map/measure-tool").then((m) => m.MeasureTool);
const drawOverMap = () => import("../draw/draw-over-map").then((m) => m.DrawOverMap);
const archivePanel = () => import("./archive-panel").then((m) => m.ArchivePanel);
const fadingDetail = () => import("./floating-detail").then((m) => m.FadingDetail);
const keyPanel = () => import("./key-panel").then((m) => m.KeyPanel);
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

/** Whether the colors are hard to tell apart (./color-hint). It can wait: nothing says so when it can't be loaded. */
export const ColorHint = (props: { data: RadarData; moved?: MlMap | null; inKey?: boolean }) => <LayerPart load={colorLine} props={props} />;

/**
 * A tool over the map whose code comes once the page is quiet or with the first press (use-dialog-part): the tap that
 * opens it finds it there. Until then, or without it, it's open all the same: Escape closes it, and a tap on the map
 * (`map`: whose clicks the tool takes) opens nothing.
 */
export function MapTool<P extends object>({ load, open, onClose, map = null, meanwhile, now = false, props }: { load: () => Promise<React.ComponentType<P>>; open: boolean; onClose: () => void; map?: MlMap | null; /** Stands there until the code is, on a slow line. */ meanwhile?: React.ReactNode; /** Its turn has come: don't wait for a quiet page or a press. */ now?: boolean; props: P }) {
  const { Part, failed, gone, retry } = useDialogPart(load, open, now);
  const waiting = open && !Part;
  useHotkeys({ Escape: onClose }, waiting);
  const asked = useRef<Element | null>(null);
  useEffect(() => {
    if (waiting) asked.current = document.activeElement;
    else if (!open) asked.current = null;
  }, [waiting, open]);
  useEffect(() => {
    if (!waiting || !map) return;
    claimClicks(map, true);
    return () => claimClicks(map, false);
  }, [waiting, map]);
  if (!open) return null;
  if (Part)
    return (
      <AskedFrom value={asked}>
        <Part {...props} />
      </AskedFrom>
    );
  return failed ? <LoadFailed gone={gone} onRetry={retry} onClose={onClose} className="top-[var(--map-tools-top,12px)] left-[var(--map-tools-left,50%)] translate-x-[var(--map-tools-shift,-50%)]" /> : meanwhile;
}

/** Distance and bearing. Inside the map: it takes its clicks. */
export function Measuring({ open, ...props }: { open: boolean } & Parameters<Awaited<ReturnType<typeof measureTool>>>[0]) {
  const { map } = useMapContext();
  return <MapTool load={measureTool} open={open} onClose={props.onClose} map={map} props={props} />;
}
export const Drawing = ({ open, onClose, ...props }: { open: boolean; onClose: () => void } & Parameters<Awaited<ReturnType<typeof drawOverMap>>>[0]) => <MapTool load={drawOverMap} open={open} onClose={onClose} map={props.map} props={props} />;
/** Pick a past date. */
export const Archive = ({ open, ...props }: { open: boolean } & Parameters<Awaited<ReturnType<typeof archivePanel>>>[0]) => <MapTool load={archivePanel} open={open} onClose={props.onClose} props={props} />;
/** What the colors and the marks mean, and the credits. Its code comes with the first radar picture: from then on there's something to ask about. */
export function Key({ open, ...props }: { open: boolean } & Parameters<Awaited<ReturnType<typeof keyPanel>>>[0]) {
  const { loop } = useLoop();
  return <MapTool load={keyPanel} open={open} onClose={props.onClose} now={loop.buffered > 0} meanwhile={<KeyComing className={props.className} style={props.style} />} props={props} />;
}
/** The press is answered at once: on a slow line the key's code takes seconds. */
function KeyComing({ className, style }: Pick<React.ComponentProps<"section">, "className" | "style">) {
  const t = useT();
  return (
    <section {...MAP_OVERLAY} aria-label={t("Key and credits")} aria-busy className={cn("on-frame map-card px-3.5 py-3 text-sm text-ink", className)} style={style}>
      <h3 className="font-semibold">{t("Key and credits")}</h3>
      <p role="status" className="mt-1 text-ink-2">{t("Loading")}</p>
    </section>
  );
}

export const FLOATING_DETAIL = "on-frame map-card pointer-events-auto max-h-full overflow-y-auto overscroll-contain";
/** The card of what's selected (`id`), on the map of a large screen. It fades with the animation library, which comes once the page is quiet or with the first press; without it the card is simply there. */
export function FloatingDetail({ id, children }: React.PropsWithChildren<{ id: string | null }>) {
  const { Part } = useDialogPart(fadingDetail, false);
  // One that opened without it stays as it is until it closes: changed for the fading one it would blink.
  const [plain, setPlain] = useState(false);
  if (plain !== (!!id && (plain || !Part))) setPlain(!plain);
  if (Part && !plain) return <Part id={id}>{children}</Part>;
  return id ? (
    <div key={id} {...MAP_OVERLAY} className={FLOATING_DETAIL}>
      {children}
    </div>
  ) : null;
}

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

/** The dialog that turns the loop into a video or GIF. */
export function LoopExport({
  data: d,
  map,
  open,
  onClose,
  noteClass,
  overlay,
  playsTo,
}: {
  data: RadarData;
  map: MlMap | null;
  open: boolean;
  onClose: () => void;
  /** Where the note goes when it can't be loaded. */
  noteClass?: string;
  /** Broadcast mode's graphics, over every frame. */
  overlay?: ExportLoopProps["overlay"];
  playsTo?: ExportLoopProps["playsTo"];
}) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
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
    const notes = [...(rotation ? [rotation] : []), ...(streets ? [spotWords({ time: d.now }, d.product.isSite || useOwnMap.getState().state === "shown", fmt.distanceKm, t)] : []), ...(d.autoOutlook.areas.length && !overlay ? [t("Automatic storm outlook areas are Storm Central's own, unofficial")] : []), ...(overlay ? [] : [...floodClipNote(d.layers.showFlood ? getFloodView() : null, t), ...(groundInView(d) ? [`${t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)} (USGS)`] : [])])];
    return notes.join("\n") || undefined;
  };
  if (failed) return <LoadFailed gone={gone} onRetry={retry} onClose={close} className={noteClass} />;
  return Part ? <Part open={open} onClose={onClose} map={map} loop={loop} playsTo={playsTo} speed={d.radar.speed} shows={(f) => frameSays(f, d.product, t)} subtitle={d.placeName} note={note} timeZone={d.timeZone} overlay={overlay} /> : null;
}
