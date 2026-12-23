"use client";

import type { Map as MlMap } from "maplibre-gl";
import { AnimatePresence, motion } from "motion/react";
import { Info, PencilLine } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useHeight, useSize } from "@/hooks/use-height";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useIsDesktop, useMediaQuery } from "@/hooks/use-media-query";
import { useOpening } from "@/hooks/use-opening";
import { openEnded } from "@/lib/alert-when";
import { useT } from "@/lib/i18n/use-t";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { mainTracks } from "@/lib/opening-tracks";
import type { ArchiveEvent } from "@/lib/radar/archive";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import type { RadarSettings } from "@/store/app-store";
import { DrawCanvas, DrawToolbar } from "../draw/draw-tools";
import { useLiveDrawingPublisher, usePresenter } from "../draw/live-drawing";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { useWarningFrame } from "../map/layers/use-warning-frame";
import { WideViewButton } from "../map/layers/wide-view-button";
import { OpeningLead } from "../opening";
import { LayerControls } from "../radar/layers-tab";
import { KeyButton, KeyPanel, LegendCard, ScaleWords } from "../radar/legend-card";
import { LoopProvider, useLoop } from "../radar/loop-context";
import { LayerLegends, MapNotes } from "../radar/map-notes";
import { LoopExport, OnAir } from "../radar/on-demand";
import { HiddenColumn, RadarColumn, useColumnOpen } from "../radar/radar-column";
import { RadarMap } from "../radar/radar-map";
import { DetailBox, type PanelActions } from "../radar/radar-panel";
import { PhoneSheet } from "../radar/radar-phone";
import { SelectionDetail, useActiveSelection, type Selection, type SelectionKind } from "../radar/radar-selection";
import { DesktopTimeBar, GHOST_BUTTON, PhoneTimeBar, type BarWarning } from "../radar/time-bar";
import { ArchivePanel, ToolsMenu, ToolStrip, useRadarTools, ZOOM_BUTTON, ZoomPair } from "../radar/tools";
import { useRadarCamera, type Padding } from "../radar/use-radar-camera";
import { useRadarData } from "../radar/use-radar-data";
import { useRadarTabs, type PanelTab } from "../radar/use-radar-tabs";
import { IconButton } from "../ui/button";
import type { Detent } from "../ui/sheet";

/** Viewports this short (a phone on its side): one-row time bar, and the column starts hidden. */
const SHORT_QUERY = "(max-height: 520px)";
/** An upright tablet: beside the column the map is narrow and has height to spare. */
const TALL_QUERY = "(max-width: 1023px) and (min-height: 900px)";
/** Where a detail fits on the map between the legend and the tools. Elsewhere it takes the list's place in the panel. */
const FLOAT_QUERY = "(min-width: 1420px) and (min-height: 600px)";
const DETAIL_W = 380;

const appear = {
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.18, ease: "easeOut" },
} as const;

/** 15 km to every side of a place: what a map opens on for storms on their way there, beside their arrows. */
function around({ lat, lon }: LatLon): PolygonalGeometry {
  const y = 15 / 111;
  const x = y / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return { type: "Polygon", coordinates: [[[lon - x, lat - y], [lon + x, lat - y], [lon + x, lat + y], [lon - x, lat + y], [lon - x, lat - y]]] };
}

/** The loop's keys: Space plays and pauses, the arrows step. */
function LoopKeys() {
  const { loop } = useLoop();
  useHotkeys({
    " ": (e) => {
      e.preventDefault();
      loop.toggle();
    },
    ArrowLeft: () => loop.step(-1),
    ArrowRight: () => loop.step(1),
  });
  return null;
}

/** The least the map keeps on a phone, where the page scrolls instead (`barCovered` counts with the same). */
const MAP_MIN = "min-h-[min(200px,32vh)]";

/** Someone else's dialog is open (a warning's text, the export): Escape is for that one. */
const dialogOpen = () => !!document.querySelector("[aria-modal=true], dialog[open]");

/**
 * Radar.
 * - Desktop: the column on the left (the place, what leads, the storms on their way, the tabs), the map with its
 *   legend and tools beside it, the time bar across the bottom. The column can be hidden; the place and a small slab
 *   then stay on the map. A phone on its side has the same page, with the column hidden and a one-row time bar.
 * - Phones: the slab, the map, the scale and the time bar, and a sheet (peek, half, full) with the tabs and details.
 * With `studio` it's the /broadcast page: the map full screen with on-air graphics (components/broadcast).
 *
 * The map takes the room the rest leaves, so little covers it; its camera padding is what still does.
 */
export function SevereMode({ studio }: { studio?: { onExit: () => void } } = {}) {
  const t = useT();
  const broadcasting = !!studio;
  const desktop = useIsDesktop();
  const short = useMediaQuery(SHORT_QUERY);
  const large = useMediaQuery("(min-width: 1280px)");
  const medium = useMediaQuery("(min-width: 1024px)");
  const float = useMediaQuery(FLOAT_QUERY);
  const tall = useMediaQuery(TALL_QUERY);
  const [map, setMap] = useState<MlMap | null>(null);
  const { open: panelOpen, show: showPanel, forDetail, afterDetail } = useColumnOpen(() => typeof window === "undefined" || !window.matchMedia(SHORT_QUERY).matches);
  const [picked, setPicked] = useState<PanelTab | null>(null);
  const [detent, setDetent] = useState<Detent>("peek");
  const [sheet, setSheet] = useState<Record<Detent, number> | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  /** Phones: the tabs were asked for while something is selected. */
  const [tabsInFront, setTabsInFront] = useState(false);
  const [legendRef, legendH] = useHeight<HTMLDivElement>();
  const [stripRef, strip] = useSize<HTMLDivElement>();
  const [barRef, barH] = useHeight<HTMLDivElement>();
  const [pageRef, pageH] = useHeight<HTMLDivElement>();
  const [slabRef, slabH] = useHeight<HTMLDivElement>();
  const tools = useRadarTools();

  const data = useRadarData({ map, chasersOpen: picked === "chasers", onAir: !!studio });
  const { loc, radar, setRadar, archived, now, timeZone, product } = data;
  const opening = useOpening({ estimate: !broadcasting });
  const mapped = radar.showTracks;
  const active = useActiveSelection(selection, data);
  const { items, tab } = useRadarTabs(data, opening, picked);

  // Drawing on the map (a telestrator), optionally on the live stream.
  const presenter = usePresenter();
  const airStatus = useLiveDrawingPublisher(presenter);

  // ── Selection ─────────────────────────────────────────────────────────────
  const floating = desktop && float;
  const select = useCallback(
    (kind: SelectionKind, id: string) => {
      setSelection({ kind, id });
      setTabsInFront(false);
      // On air the picked warning leads the picture.
      if (broadcasting && kind === "alert") useAirStore.getState().setPick({ id });
      if (floating || broadcasting) return;
      if (desktop) forDetail();
      else setDetent((d) => (d === "full" ? "full" : "half"));
    },
    [floating, desktop, broadcasting, forDetail],
  );
  const clearSelection = useCallback(() => {
    setSelection(null);
    setTabsInFront(false);
    if (broadcasting) useAirStore.getState().setPick("auto");
    afterDetail();
  }, [broadcasting, afterDetail]);

  // ── The map's covered edges ───────────────────────────────────────────────
  const hidden = desktop && !panelOpen;
  const hasFloat = floating && !!active;
  const sheetOver = !desktop && sheet && detent !== "peek" ? Math.max(0, sheet.half - sheet.peek - barH) : 0;
  // Very large text or zoom: everything is taller than the screen, and the time bar starts out under the sheet.
  const barCovered = !desktop && !!sheet && pageH > 0 && slabH + Math.min(200, window.innerHeight * 0.32) + barH + sheet.peek > pageH + 1;
  const padding = useMemo<Padding>(() => {
    // On air nothing covers the map.
    if (broadcasting) return { top: 0, left: 0, right: 0, bottom: 0 };
    if (!desktop) return { top: 8, left: 8, right: 8, bottom: 8 + sheetOver };
    // On a short screen the hidden column's card fills the left; elsewhere cards lie along the top.
    if (short) return { top: 12, left: hidden ? 384 : 12, right: 12, bottom: 12 };
    // Beside the column on a tall, narrow window the storm goes above the tools: beside them it would be half as large.
    // (With enlarged text the cards leave too little height for that.)
    if (tall && !hidden && strip.height && legendH + strip.height < 560) return { top: legendH + 28, left: 16, right: 16, bottom: strip.height + 28 };
    return { top: legendH ? legendH + 28 : 16, left: 16, right: (strip.width || 74) + 28 + (hasFloat ? DETAIL_W + 12 : 0), bottom: 12 };
  }, [broadcasting, desktop, short, tall, hidden, legendH, strip, hasFloat, sheetOver]);

  // Storms on their way without a warning: just as close, or their dashed arrows would be specks beside the place.
  const storms = mapped && !opening.lead && opening.marks.length > 0;
  const near = useMemo(() => (storms ? { id: `storms ${loc.lat},${loc.lon}`, geometry: around(loc) } : null), [storms, loc]);
  const frame = useWarningFrame({
    map,
    alert: opening.lead ?? near,
    place: loc,
    marks: mapped ? opening.marks : undefined,
    now: opening.marksAt,
    padding,
    openingZoom: product.isSite ? 7.5 : 6,
    enabled: !broadcasting && !archived,
  });
  const camera = useRadarCamera(map, padding, frame.view != null, frame.view === "wide" ? frame.showWide : frame.showWarning);
  const { touched } = frame;
  const { showArea, showPoint } = camera;
  const { setArchive } = tools;
  const actions = useMemo<PanelActions>(
    () => ({
      focusAlert: (a) => {
        select("alert", a.id);
        if (!a.geometry) return;
        touched();
        showArea(a.geometry);
      },
      focusPoint: (kind, id, lon, lat) => {
        select(kind, id);
        touched();
        showPoint({ lat, lon });
      },
      showEvent: (e: ArchiveEvent) => {
        touched();
        // All of it: a past storm is a region, however close the map was.
        showPoint(e, { d: 1.2, near: false });
        setArchive(false);
      },
    }),
    [select, touched, showArea, showPoint, setArchive],
  );

  // ── Keys ──────────────────────────────────────────────────────────────────
  useHotkeys({
    Escape: () => {
      // One thing at a time, the topmost first. Measuring and drawing close themselves.
      // On air, clearing takes a picked warning off again; the layers panel there is a dialog that leaves the map in use.
      if (dialogOpen() || (broadcasting && document.querySelector("[role=dialog]"))) return;
      if (tools.menu) tools.setMenu(false);
      else if (tools.key) tools.setKey(false);
      else if (tools.archive) tools.setArchive(false);
      else if (tools.measuring || tools.drawing) return;
      else clearSelection();
    },
  });

  // ── The time bar's marks ──────────────────────────────────────────────────
  const arrivals = useMemo(() => (archived ? [] : mainTracks(opening.tracks).map((l) => ({ id: l.id, at: l.at, kind: l.kind }))), [archived, opening.tracks]);
  const lead = opening.opening.warning;
  const leadAlert = lead?.alert;
  const leadLevel = lead?.level;
  const barWarning = useMemo<BarWarning | null>(() => {
    if (archived || !leadAlert || !leadLevel || openEnded(leadAlert)) return null;
    const from = Date.parse(leadAlert.onset ?? leadAlert.sent);
    const until = Date.parse(leadAlert.ends ?? leadAlert.expires);
    return Number.isFinite(from) && Number.isFinite(until) ? { from, until, level: leadLevel } : null;
  }, [archived, leadAlert, leadLevel]);
  const onSpeed = useCallback((speed: RadarSettings["speed"]) => setRadar({ speed }), [setRadar]);
  const bar = { speed: radar.speed, onSpeed, now, timeZone, arrivals, warning: barWarning, archived };

  // ── The panel ─────────────────────────────────────────────────────────────
  const openSheet = useCallback((to?: PanelTab) => {
    if (to) {
      setPicked(to);
      setTabsInFront(true);
    }
    setDetent((d) => (d === "peek" ? "half" : d));
  }, []);
  // Wider with larger text, as far as the map can spare it.
  const columnWidth = short ? "300px" : `max(${large ? "372px" : medium ? "340px" : "320px"}, min(23.25rem, 36vw))`;
  const pickDate = useCallback(() => setArchive(true), [setArchive]);
  const closeKey = () => tools.setKey(false);
  const toggleKey = () => tools.setKey(!tools.key);

  const keyButton = (
    <KeyButton open={tools.key} onClick={toggleKey} className={GHOST_BUTTON}>
      <Info className="size-[17px]" aria-hidden />
      {/* Where "Tools" is a long word there isn't room for both on a phone. */}
      <span className={cn(t("Tools").length > 7 && !desktop && "sr-only")}>{t("Key")}</span>
    </KeyButton>
  );
  const wideView = { view: frame.view, onWide: frame.showWide, onWarning: frame.showWarning, back: near ? t("Storm area") : undefined };
  const scale = <ScaleWords family={product.family} className="[--scale-h:8px]" />;

  return (
    <LoopProvider options={data.loopOptions}>
      <LoopKeys />
      <div
        ref={pageRef}
        // What the keyboard reaches here stops above the sheet, not under it.
        style={sheet && !desktop ? { scrollPaddingBottom: sheet.peek } : undefined}
        className={cn(
          "absolute inset-0 flex flex-col",
          broadcasting ? "bg-canvas" : "on-frame pr-[env(safe-area-inset-right)]",
          // With large text on a phone it's all taller than the screen: then it scrolls, and the map keeps some room.
          !broadcasting && !desktop && "overflow-x-hidden overflow-y-auto overscroll-contain",
        )}
      >
        {!broadcasting && !desktop && (
          <div ref={slabRef} data-off-air className="relative z-10 shrink-0">
            <OpeningLead model={opening} size="bar" mapped={mapped} />
          </div>
        )}
        <div className={cn("relative flex flex-1", !broadcasting && !desktop ? MAP_MIN : "min-h-0")}>
          {!broadcasting && desktop && panelOpen && (
            <RadarColumn
              data={data}
              opening={opening}
              mapped={mapped}
              items={items}
              tab={tab}
              onTab={setPicked}
              selection={selection}
              detail={floating ? null : active}
              onBack={clearSelection}
              onHide={() => showPanel(false)}
              actions={actions}
              width={columnWidth}
            />
          )}
          <div
            className={cn("relative isolate min-w-0 flex-1 overflow-hidden", broadcasting ? "" : desktop && !short ? "[--map-tools-right:102px]" : "[--map-tools-right:10px]")}
            // Where the measuring line and the drawing tools go, clear of the cards.
            style={!broadcasting && desktop && legendH ? ({ "--map-tools-top": `${(short ? 43 : legendH) + 28}px`, "--map-tools-left": short && hidden ? "384px" : "16px", "--map-tools-shift": "0px" } as React.CSSProperties) : undefined}
          >
            <RadarMap
              data={data}
              opening={opening}
              selection={selection}
              onSelect={select}
              onReady={setMap}
              padding={padding}
              measuring={tools.measuring}
              onStopMeasuring={() => tools.setMeasuring(false)}
              broadcasting={broadcasting}
            />
            {tools.drawing && <DrawCanvas map={map} />}
            {tools.drawing && <DrawToolbar presenter={presenter} airStatus={airStatus} side={broadcasting ? "left" : "right"} wide={!broadcasting && (!desktop || short)} />}

            {/* Over the map on a desktop: the legend (and the hidden column's card) along the top, the tools down the right. */}
            {!broadcasting && desktop && (
              <>
                <div ref={legendRef} className={cn("pointer-events-none absolute z-[35] flex flex-wrap items-start justify-between gap-[12px]", short ? "inset-[12px]" : "top-[16px] right-[16px] left-[16px]")}>
                  <div className={cn("flex min-w-0 flex-wrap items-start gap-[12px]", short && "h-full flex-1 justify-between")}>
                    {hidden && <HiddenColumn opening={opening} mapped={mapped} count={data.alerts.ranked.length} onShow={() => showPanel(true)} className="max-h-full w-[360px] max-w-full shrink-0 overflow-y-auto" />}
                    {short ? (
                      !tools.drawing && <div {...MAP_OVERLAY} data-chrome className="on-frame map-card pointer-events-auto min-w-[200px] flex-1 px-3 pt-2 pb-1.5 max-w-[360px]">
                        {scale}
                      </div>
                    ) : (
                      <LegendCard data={data} keyOpen={tools.key} onKey={toggleKey} />
                    )}
                  </div>
                  {/* At the right edge, or under the legend at the left where the tools would cover it. */}
                  {!short && <WideViewButton {...wideView} className="pointer-events-auto" />}
                </div>
                {!short && (
                  <div ref={stripRef} className="absolute right-[16px] bottom-[16px] z-[35]">
                    <ToolStrip map={map} tools={tools} onTouch={touched} />
                  </div>
                )}
              </>
            )}

            {/* Along the foot of the map: what belongs to the layers that are on. */}
            {!broadcasting && (
              <div
                className={cn("pointer-events-none absolute z-[33] flex items-end justify-between gap-2", desktop && !short ? "right-[114px] bottom-[16px] left-[16px]" : "right-[10px] bottom-[10px] left-[10px]")}
                // Phones: above the sheet while it's half open.
                style={sheetOver ? { bottom: sheetOver + 10 } : undefined}
              >
                <MapNotes data={data} legends={desktop && !short} onPickDate={pickDate} className="flex-1" />
                {(!desktop || short) && (
                  <ZoomPair map={map} onTouch={touched} before={<WideViewButton {...wideView} icon className={ZOOM_BUTTON} />} className="pointer-events-auto ml-auto" />
                )}
              </div>
            )}

            {!broadcasting && tools.archive && (
              <ArchivePanel
                timeZone={timeZone}
                onEvent={actions.showEvent}
                onClose={() => tools.setArchive(false)}
                className={cn("absolute z-40 max-h-[calc(100%-20px)]", desktop && !short ? "right-[106px] bottom-4 w-[min(360px,calc(100%-122px))]" : "right-2.5 bottom-2.5 w-[min(380px,calc(100%-20px))]")}
              />
            )}
            {!broadcasting && tools.key && (
              <KeyPanel
                data={data}
                map={map}
                phone={!desktop || short}
                onClose={closeKey}
                extra={(!desktop || short) && <div className="map-cards space-y-2 empty:hidden [&>.overlay]:w-full!">{<LayerLegends data={data} />}</div>}
                className={cn("absolute z-40", desktop && !short ? "left-4 w-[min(436px,calc(100%-32px))] max-h-[calc(100%-var(--map-tools-top,150px)-16px)]" : "right-2.5 bottom-2.5 max-h-[calc(100%-20px)] w-[min(420px,calc(100%-20px))]")}
                style={desktop && !short ? { top: legendH + 24 } : undefined}
              />
            )}

            {/* Details, where the map has room for them beside the storm. */}
            {!broadcasting && floating && (
              <div className="pointer-events-none absolute top-4 right-[106px] bottom-4 z-[36]" style={{ width: DETAIL_W }}>
                <AnimatePresence mode="wait">
                  {active && (
                    <motion.div key={`${active.kind}-${active.id}`} {...appear} {...MAP_OVERLAY} className="on-frame map-card pointer-events-auto max-h-full overflow-y-auto overscroll-contain">
                      <DetailBox active={active}>
                        <SelectionDetail active={active} data={data} opening={opening} onClose={clearSelection} />
                      </DetailBox>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

        {!broadcasting &&
          (desktop && !short ? (
            <DesktopTimeBar {...bar} columnWidth={panelOpen ? columnWidth : null} />
          ) : (
            // Under the open sheet nothing here can be seen, so the keyboard doesn't go there either (the sheet has its own play button).
            <div ref={barRef} inert={!desktop && detent !== "peek"} className="relative z-20 shrink-0">
              <PhoneTimeBar {...bar} row={desktop} source={product.site?.icao} scale={scale} tools={{ key: keyButton, menu: <ToolsMenu map={map} tools={tools} /> }} />
            </div>
          ))}
        {!broadcasting && !desktop && (
          <>
            {/* The sheet's place at rest: the frame shows behind its round corners. */}
            <div aria-hidden data-off-air className="on-frame shrink-0" style={{ height: sheet?.peek ?? 96 }} />
            <PhoneSheet
              data={data}
              opening={opening}
              mapped={mapped}
              items={items}
              tab={tab}
              onTab={(v) => {
                setPicked(v);
                setTabsInFront(true);
              }}
              selection={selection}
              detail={active}
              tabsInFront={tabsInFront}
              onBack={clearSelection}
              actions={actions}
              detent={detent}
              barCovered={barCovered}
              onDetent={setDetent}
              onOpen={openSheet}
              onLayout={setSheet}
            />
          </>
        )}

        {studio && (
          <OnAir
            data={data}
            map={map}
            openingZoom={product.isSite ? 7.5 : 6}
            onExit={studio.onExit}
            extra={
              <IconButton size="sm" label={t("Draw on the map")} aria-pressed={tools.drawing} onClick={tools.toggleDrawing}>
                <PencilLine className="size-4" aria-hidden />
              </IconButton>
            }
            layers={<LayerControls data={data} />}
          />
        )}
        {!broadcasting && <LoopExport data={data} map={map} open={tools.exporting} onClose={() => tools.setExporting(false)} noteClass={!desktop ? "bottom-[250px]" : short ? "bottom-[72px]" : "bottom-[124px]"} />}
      </div>
    </LoopProvider>
  );
}
