"use client";

import type { Map as MlMap } from "maplibre-gl";
import { Info } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCalmMap } from "@/hooks/use-calm-map";
import { useHeight, useSize } from "@/hooks/use-height";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { STILL, useIsDesktop, useMediaQuery } from "@/hooks/use-media-query";
import { usePart } from "@/hooks/use-part";
import { useOpening } from "@/hooks/use-opening";
import { useStormsSeen } from "@/hooks/use-overhead";
import { useT } from "@/lib/i18n/use-t";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import type { NowcastMap } from "@/hooks/use-nowcast";
import type { FramedMap } from "@/lib/map-framer";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { useAppStore, type RadarSettings } from "@/store/app-store";
import { closeStorm3d, useStorm3d, viewToKeep, type View } from "@/store/storm-3d-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { useWarningFrame } from "../map/layers/use-warning-frame";
import { WideViewButton } from "../map/layers/wide-view-button";
import { PhoneLead, VERY_LARGE } from "../opening/brief-lead";
import { KeyButton, LegendCard, ScaleWords } from "../radar/legend-card";
import { namesRiver } from "@/lib/flood-part";
import { LayerFeeds } from "../radar/layer-feeds";
import { LoopProvider, useLater, useLoop } from "../radar/loop-context";
import { RadarReading } from "../radar/reading-line";
import { CloudsKey, FloodZonesKey, LayerLegends, MapNotes, RoadsNote, SurgeMapKey } from "../radar/map-notes";
import { Archive, ColorHint, Drawing, FloatingDetail, Key, LoopExport } from "../radar/on-demand";
import { SHORT_QUERY, useColumnWidth } from "../radar/column-size";
import { HiddenColumn, RadarColumn, useColumnOpen } from "../radar/radar-column";
import { MapStage } from "../radar/map-stage";
import { DetailBox, type PanelActions } from "../radar/radar-panel";
import { PhoneSheet, sheetAtRest } from "../radar/radar-phone";
import { cellGone, SelectionDetail, useActiveSelection, type Selection, type SelectionKind } from "../radar/radar-selection";
import { DesktopTimeBar, GHOST_BUTTON, PhoneTimeBar } from "../radar/time-bar";
import { ThreeDButton, ToolsMenu, ToolStrip, useRadarTools, ZOOM_BUTTON, ZoomPair, type Zooms } from "../radar/tools";
import { keepView } from "@/lib/keep-view";
import { offerWarnings } from "@/lib/open-warnings";
import { takeView } from "@/lib/take-view";
import type { Padding } from "@/lib/map/padding";
import { useRadarCamera } from "../radar/use-radar-camera";
import { useRadarData } from "../radar/use-radar-data";
import { useRadarTabs, type PanelTab } from "../radar/use-radar-tabs";
import { barSpot } from "../shell/bar-spot";
import type { Detent } from "../ui/sheet";

/** An upright tablet: beside the column the map is narrow and has height to spare. */
const TALL_QUERY = "(width < 64rem) and (min-height: 900px)";
/** Where a detail fits on the map between the legend and the tools. Elsewhere it takes the list's place in the panel. */
const FLOAT_QUERY = "(min-width: 1420px) and (min-height: 600px)";
const DETAIL_W = 380;

/** 15 km to every side of a place: what a map opens on for storms on their way there, beside their arrows. */
function around({ lat, lon }: LatLon): PolygonalGeometry {
  const y = 15 / 111;
  const x = y / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return { type: "Polygon", coordinates: [[[lon - x, lat - y], [lon + x, lat - y], [lon + x, lat + y], [lon - x, lat + y], [lon - x, lat - y]]] };
}

/** Says for all that's in it when an hour that's still to come is on the map (`data-later`): none of it has to be drawn again for that. */
function Page(props: React.ComponentProps<"div">) {
  return <div data-later={useLater() || undefined} {...props} />;
}

/** The loop's keys: Space plays and pauses, the arrows step. */
function LoopKeys() {
  const { loop } = useLoop();
  // A storm in 3D is one scan: the loop waits.
  const still = useStorm3d((s) => s.says);
  useHotkeys(still ? {} : {
    " ": (e) => {
      e.preventDefault();
      loop.toggle();
    },
    // With Shift they turn the map in 3D.
    ArrowLeft: (e) => !e.shiftKey && loop.step(-1),
    ArrowRight: (e) => !e.shiftKey && loop.step(1),
  });
  return null;
}

/** The least of the map that stays free on a phone, where the page scrolls instead (`barCovered` counts with the same). */
const mapMin = (large: boolean) => (large ? "34vh" : "min(200px, 32vh)");
const mapMinPx = (large: boolean) => (large ? window.innerHeight * 0.34 : Math.min(200, window.innerHeight * 0.32));
/** This much of it is given up first, when that keeps the whole time bar in sight: under a tall warning. */
const MAP_GIVES = 64;

/** What the page wants back when it loads itself again (lib/keep-view). */
interface RadarView {
  open: boolean;
  tab: PanelTab | null;
  detent: Detent;
  map: Pick<View, "center" | "zoom" | "bearing" | "pitch"> | null;
}

/** Where the map was moved to, or null while it's as it opened: then it opens like that again, and still goes to a warning by itself. */
function movedView(map: MlMap, place: { lat: number; lon: number }, zoom: number): RadarView["map"] {
  const view = viewToKeep(map);
  const { center: c } = view;
  return Math.abs(c.lat - place.lat) < 0.01 && Math.abs(c.lng - place.lon) < 0.01 && Math.abs(view.zoom - zoom) < 0.05 ? null : view;
}

const loadMove = () => import("../map/move-buttons").then((m) => m.MoveButtons);

export { mapBeforePage } from "../radar/map-basics";

/** With less map than this (px) over the open sheet the zoom buttons give way: two fingers do it, and the sheet's handle brings them back. */
const ZOOM_ROOM = 130;

/** Someone else's dialog is open (a warning's text, the export): Escape is for that one. */
const dialogOpen = () => !!document.querySelector("[aria-modal=true], dialog[open]");

/**
 * Radar.
 * - Desktop: the column on the left (the place, what leads, the storms on their way, the tabs), the map with its
 *   legend and tools beside it, the time bar across the bottom. The column can be hidden; the place and a small slab
 *   then stay on the map. A phone on its side has the same page, with the column hidden and a one-row time bar.
 * - Phones: the map with the slab along its top, the scale and the time bar, and a sheet (peek, half, full) with the
 *   tabs and details. The slab lies on the map: it comes a moment later, and would push the map down.
 *
 * The map takes the room the rest leaves, so little covers it; its camera padding is what still does.
 */
export function SevereMode() {
  const t = useT();
  const desktop = useIsDesktop();
  const short = useMediaQuery(SHORT_QUERY);
  /** A phone, also held sideways where it has the desktop's page. */
  const small = !desktop || short;
  const columnWidth = useColumnWidth();
  const float = useMediaQuery(FLOAT_QUERY);
  const tall = useMediaQuery(TALL_QUERY);
  const coarse = useMediaQuery("(pointer: coarse)");
  const [map, setMap] = useState<MlMap | null>(null);
  /** What there is before the map is ready: its zoom buttons work from the first moment on, and it says what's in view. */
  const [early, setEarly] = useState<(Zooms & NowcastMap) | null>(null);
  // A rotation tapped on Daily's map: this page opens with its details.
  const cellAsked = useAppStore((s) => s.cellAsked);
  const [asked] = useState(cellAsked);
  // The page has loaded itself again: as it was.
  const [back] = useState(() => (asked ? null : takeView<RadarView>()));
  const { open: panelOpen, show: showPanel, forDetail, afterDetail } = useColumnOpen(() => back?.open ?? (!!asked || typeof window === "undefined" || !window.matchMedia(SHORT_QUERY).matches));
  const [picked, setPicked] = useState<PanelTab | null>(back?.tab ?? null);
  const [detent, setDetent] = useState<Detent>(back?.detent ?? (asked ? "half" : "peek"));
  const [sheet, setSheet] = useState<Record<Detent, number> | null>(null);
  const [selection, setSelection] = useState<Selection | null>(asked ? { kind: "cell", id: asked, rotation: useAppStore.getState().cellTvs } : null);
  /** Phones: the tabs were asked for while something is selected. */
  const [tabsInFront, setTabsInFront] = useState(false);
  const [legendRef, legendH] = useHeight<HTMLDivElement>();
  const [stripRef, strip] = useSize<HTMLDivElement>();
  const [barRef, barH] = useHeight<HTMLDivElement>();
  const [pageRef, pageH] = useHeight<HTMLDivElement>();
  const [slabRef, slabH] = useHeight<HTMLDivElement>();
  /** Where the 3D button says something: along the foot of the map, over everything else there. One question at a time: the other one waits. */
  const [line, setLine] = useState<HTMLElement | null>(null);
  const tools = useRadarTools();

  const large = useMediaQuery(VERY_LARGE);
  /** Held sideways a phone has the time bar in one row; also one too narrow for the desktop's page, unless something is in effect there: its slab and that bar would leave the map too low for the place. */
  const oneRow = short && (desktop || (!large && !slabH));
  const barMore = useAppStore((s) => s.radar.barMore);
  const data = useRadarData({ map, early, chasersOpen: picked === "chasers", later: desktop || oneRow || barMore });
  const { loc, radar, setRadar, archived, now, timeZone, product } = data;
  const opening = useOpening();
  useStormsSeen(opening);
  const mapped = radar.showTracks;
  const active = useActiveSelection(selection, data);
  if (cellGone(selection, data)) setSelection(null);
  // The map marks the automatic outlook's area by its name in the newest file; the page goes on with the one picked.
  const marked = active?.kind === "auto-outlook" ? active.area?.id : undefined;
  const onMap = useMemo(() => (marked && selection ? { ...selection, id: marked } : selection), [marked, selection]);
  const { items, tab } = useRadarTabs(data, opening, picked);
  // Something picked in a list is shown on the whole map: what was picked may be among what's put away.
  const wanted = selection && selection.kind !== "alert";
  const { calm, all, toggle: toggleAll } = useCalmMap(opening.opening, radar, !desktop && !archived);

  // ── Selection ─────────────────────────────────────────────────────────────
  const floating = desktop && float;
  const { cellList } = data;
  const select = useCallback(
    (kind: SelectionKind, id: string) => {
      setSelection({ kind, id, rotation: kind === "cell" && cellList.some((c) => c.id === id && c.tvs) });
      setTabsInFront(false);
      if (floating) return;
      if (desktop) forDetail();
      else setDetent((d) => (d === "full" ? "full" : "half"));
    },
    [cellList, floating, desktop, forDetail],
  );
  const clearSelection = useCallback(() => {
    setSelection(null);
    setTabsInFront(false);
    afterDetail();
  }, [afterDetail]);

  // ── The map's covered edges ───────────────────────────────────────────────
  const hidden = desktop && !panelOpen;
  const hasFloat = floating && !!active;
  // A phone's sheet makes room for the storm in 3D.
  const on3d = useStorm3d((s) => s.cell?.id);
  // It belongs to this page: whatever happens on another one (a warning, another place), nobody comes back to an old scan.
  useEffect(() => closeStorm3d, []);
  const [had3d, setHad3d] = useState(on3d);
  if (had3d !== on3d) {
    setHad3d(on3d);
    if (on3d && !desktop) setDetent("peek");
  }
  // Very large text or zoom: everything is taller than the screen, and the time bar starts out under the sheet.
  const over = !desktop && !!sheet && pageH > 0 ? slabH + mapMinPx(large) + barH + sheet.peek - pageH : 0;
  // With very large text the map keeps its third, and the time bar goes under the sheet, which has the play button.
  const gives = large ? 1 : MAP_GIVES;
  const mapGives = over > 1 && over <= gives;
  const barCovered = over > gives;
  // The open sheet lies over the time bar and then over the map; where the bar is under it already, over that much more of the map.
  const sheetOver = !desktop && sheet && detent !== "peek" ? Math.max(0, sheet.half - sheet.peek - barH + (barCovered ? over : 0)) : 0;
  /** So much of the map's foot lies under the sheet at rest, where not even the time bar has room above it. The 3D button gives way then. */
  const footUnder = barCovered && !sheetOver ? Math.max(0, over - barH) : 0;
  /** A row of the map's buttons with the gap under it: 2.75rem, but never more than 54 px (radar/tools: ZOOM_BUTTON). */
  const row = !sheet || !pageH ? 1 : 8 + Math.min(54, 2.75 * parseFloat(getComputedStyle(document.documentElement).fontSize));
  /** What is left of the map in sight when "Show all", the buttons that move it and zoom stand one above the other. */
  const left = mapMinPx(large) - (barCovered ? footUnder : over) - 4 - row * (1 + +!!toggleAll + +radar.moveButtons);
  // They go up above it where they have room; else they're away, as under a half open sheet, or for who has the buttons that move the map the page is scrolled to them.
  const footUp = left < 0 ? 0 : footUnder;
  // Half open under a warning it leaves a phone a low strip of map, and the zoom buttons lay over the place's name there.
  // Not for who has buttons to move the map: two fingers may be what they can't use.
  const zoomAway = ((sheetOver > 0 && !!opening.opening.warning && pageH - sheet!.half - slabH < ZOOM_ROOM) || (footUnder > 0 && !footUp)) && !radar.moveButtons;
  const padding = useMemo<Padding>(() => {
    // On the low map of very large text the place would lie under "Show all".
    // Where all of it is taller than the screen, the sheet at rest lies over the map's foot too. With hardly any map left in
    // sight that doesn't count: the page scrolls, and the place mustn't lie under the slab then.
    const under = over - barH;
    if (!desktop) return { top: 8 + slabH + (large && toggleAll ? 56 : 0), left: 8, right: 8, bottom: 8 + Math.max(sheetOver, under < mapMinPx(large) - 28 ? under : 0) };
    // On a short screen the hidden column's card fills the left; elsewhere cards lie along the top.
    if (short) return { top: 12, left: hidden ? 384 : 12, right: 12, bottom: 12 };
    // Beside the column on a tall, narrow window the storm goes above the tools: beside them it would be half as large.
    // (With enlarged text the cards leave too little height for that.)
    if (tall && !hidden && strip.height && legendH + strip.height < 560) return { top: legendH + 28, left: 16, right: 16, bottom: strip.height + 28 };
    return { top: legendH ? legendH + 28 : 16, left: 16, right: (strip.width || 74) + 28 + (hasFloat ? DETAIL_W + 12 : 0), bottom: 12 };
  }, [desktop, short, tall, hidden, legendH, strip, hasFloat, sheetOver, slabH, large, toggleAll, over, barH]);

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
    enabled: !archived,
  });
  const camera = useRadarCamera(map, padding, frame.view != null, frame.view === "wide" ? frame.showWide : frame.showWarning, desktop ? 0 : slabH);
  const { touched, opens } = frame;
  const given = useRef(back?.map);
  const onMapMade = useCallback(
    (map: FramedMap & Zooms & NowcastMap, goesOn: boolean) => {
      setEarly(map);
      opens(map, goesOn);
      const view = given.current;
      if (!view) return;
      given.current = null;
      touched();
      map.jumpTo({ ...view, center: [view.center.lng, view.center.lat], padding: map.getPadding() as Padding });
    },
    [opens, touched],
  );
  // What was picked may be over by now: then its details are closed, and only `active` says so.
  const busy = !!active || !!on3d || archived || tools.archive || tools.menu || tools.key || tools.exporting || tools.measuring || tools.drawing;
  const { view: framed } = frame;
  useEffect(() => keepView(() => (busy ? null : ({ open: panelOpen, tab: picked, detent, map: map && !framed ? movedView(map, loc, product.isSite ? 7.5 : 6) : null } satisfies RadarView))), [busy, panelOpen, picked, detent, map, framed, loc, product.isSite]);
  const { showArea, showPoint } = camera;
  const { setArchive } = tools;
  const actions = useMemo<PanelActions>(
    () => ({
      focusAlert: (a) => {
        select("alert", a.id);
        if (!a.geometry) return;
        touched();
        // A river's stretch is small, and its line is what counts there.
        showArea(a.geometry, namesRiver(a) ? 12 : undefined);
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

  // The storm that leads was pressed, here or on the page before.
  const { focusPoint } = actions;
  const { allCells } = data;
  useEffect(() => {
    if (!cellAsked) return;
    const cell = allCells.find((c) => c.id === cellAsked);
    // On the way here its list may not be in yet: the details are open by then, and only the map waits.
    if (cell) focusPoint("cell", cell.id, cell.lon, cell.lat);
    if (cell || !data.cells.isFetching) useAppStore.setState({ cellAsked: null });
  }, [cellAsked, allCells, focusPoint, data.cells.isFetching]);

  // ── Keys ──────────────────────────────────────────────────────────────────
  useHotkeys({
    Escape: () => {
      // One thing at a time, the topmost first. Measuring and drawing close themselves.
      if (dialogOpen()) return;
      if (tools.menu) tools.setMenu(false);
      else if (tools.key) tools.setKey(false);
      else if (tools.archive) tools.setArchive(false);
      else if (tools.measuring || tools.drawing) return;
      else if (on3d) closeStorm3d();
      else clearSelection();
    },
  });

  // ── The time bar ──────────────────────────────────────────────────────────
  // Its other form has a menu of its own: left open, it would open by itself when the bar changes back.
  const { setMenu } = tools;
  const formed = useRef(oneRow);
  useEffect(() => {
    if (formed.current === oneRow) return;
    formed.current = oneRow;
    setMenu(false);
  }, [oneRow, setMenu]);
  const pressed = useRef<{ button: HTMLElement; at: number } | null>(null);
  const openedNow = useRef(false);
  const onMore = useCallback(
    (barMore: boolean, button?: HTMLElement) => {
      openedNow.current = barMore;
      pressed.current = barMore && button ? { button, at: performance.now() } : null;
      setRadar({ barMore });
    },
    [setRadar],
  );
  // On a small phone or with large text the rows it brings lie under the sheet, and "Less" with them: the page moves up
  // to show them. Whether they do is known only once the bar and the sheet are measured, a moment after the press.
  useEffect(() => {
    if (!barMore || !barCovered || !pressed.current || performance.now() - pressed.current.at > 1000) return;
    pressed.current.button.scrollIntoView({ block: "nearest" });
  }, [barMore, barCovered, barH, sheet?.peek]);
  // Left open on an earlier visit it would now begin under the sheet, "Less" with it: then it begins closed.
  useEffect(() => {
    if (barMore && barCovered && !openedNow.current) setRadar({ barMore: false });
  }, [barMore, barCovered, setRadar]);
  // Whoever turns the forecast on in Layers wants to see it on a phone's bar too.
  const { future } = radar;
  const hadFuture = useRef(future);
  useEffect(() => {
    if (future && !hadFuture.current && !desktop) onMore(true);
    hadFuture.current = future;
  }, [future, desktop, onMore]);
  const onSpeed = useCallback((speed: RadarSettings["speed"]) => setRadar({ speed }), [setRadar]);
  const bar = { speed: radar.speed, onSpeed, now, timeZone, archived };

  // ── The panel ─────────────────────────────────────────────────────────────
  const openSheet = useCallback((to?: PanelTab) => {
    if (to) {
      setPicked(to);
      setTabsInFront(true);
    }
    setDetent((d) => (d === "peek" ? "half" : d));
  }, []);
  useEffect(() => (desktop ? undefined : offerWarnings(() => openSheet("alerts"))), [desktop, openSheet]);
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
  /** On a phone the 3D button and its line give way to an open warning, and to a sheet that leaves the map no room. */
  const tilts = !sheetOver && !footUnder && left >= row && !(large && barCovered) && active?.kind !== "alert";
  const beside = desktop || frame.view;
  const says = tilts && <div ref={setLine} className="basis-full" />;
  const wideView = { view: frame.view, onWide: frame.showWide, onWarning: frame.showWarning, back: near ? t("Storm area") : undefined };
  const scale = <ScaleWords family={product.family} className="[--scale-h:8px]" />;

  // Under a warning to act on, the loop stays with this storm: the model's hours only come when somebody picks one.
  const still = useMediaQuery(STILL);
  const { Part: Move } = usePart(loadMove, data.radar.moveButtons);
  const playsTo = !archived && opening.opening.warning ? "hour" : null;
  return (
    <LoopProvider options={{ ...data.loopOptions, playsTo, autoplay: !still }}>
      <LoopKeys />
      <LayerFeeds data={data} />
      <RadarReading archived={archived} model={opening} />
      <Page
        ref={pageRef}
        // What the keyboard reaches here stops above the sheet, not under it.
        style={sheet && !desktop ? { scrollPaddingBottom: sheet.peek } : undefined}
        className={cn(
          "group/radar on-frame absolute inset-0 flex flex-col safe-x",
          // Where no tab bar lies under it, the time bar ends above the phone's own bar for swiping.
          desktop && "pb-[env(safe-area-inset-bottom)]",
          // With large text on a phone it's all taller than the screen: then it scrolls, and the map keeps some room.
          !desktop && "overflow-x-hidden overscroll-contain",
          // Not behind the open panel. (By `touch-action` on what lies over it, a tap after a flick there was lost.)
          !desktop && (detent === "peek" ? "overflow-y-auto" : "overflow-y-hidden"),
        )}
      >
        {/* The slim bar of a warning out of sight (shell/warning-in-view): a swipe on it moves the page. */}
        {!desktop && <div ref={barSpot} className="sticky top-0 z-[36] -mr-[env(safe-area-inset-right)] -ml-[var(--safe-l)] h-0 shrink-0" />}
        {!desktop && (
          // Its own ground, or the map shows through while a warning comes in. Not quite opaque: Chromium leaves out what lies under something opaque, and cut the map off at its other end.
          <div ref={slabRef} data-slab className="absolute inset-x-0 top-0 z-10 bg-frame safe-x opacity-[0.999]">
            <PhoneLead model={opening} mapped={mapped} />
          </div>
        )}
        <div className="relative flex min-h-0 flex-1" style={!desktop && !mapGives ? { minHeight: `calc(${mapMin(large)} + ${slabH}px)` } : undefined}>
          {desktop && panelOpen && (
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
            className={cn("relative isolate min-w-0 flex-1 overflow-hidden", !small ? "[--map-tools-right:102px]" : "[--map-tools-right:10px]")}
            // Where the measuring line and the drawing tools go, clear of the cards and of a phone's slab.
            style={!desktop ? ({ "--slab-h": `${slabH}px`, "--map-tools-top": `${slabH + 12}px`, "--sheet-over": `${sheetOver}px` } as React.CSSProperties) : legendH ? ({ "--map-tools-top": `${(short ? 43 : legendH) + 28}px`, "--map-tools-left": short && hidden ? "384px" : "16px", "--map-tools-shift": "0px" } as React.CSSProperties) : undefined}
          >
            <MapStage
              data={data}
              opening={opening}
              selection={onMap}
              onSelect={select}
              onReady={setMap}
              onMap={onMapMade}
              framed={frame.view != null}
              reframe={frame.view === "wide" ? frame.showWide : frame.showWarning}
              tilted={!!(back?.map?.pitch || back?.map?.bearing)}
              padding={padding}
              calm={wanted ? null : calm}
              measuring={tools.measuring}
              onStopMeasuring={() => tools.setMeasuring(false)}
            />
            {/* First, so that its code is asked for before the rarer tools'. */}
            <Key
              open={tools.key}
              data={data}
              map={map}
              phone={small}
              calm={!!calm && !wanted}
              onClose={closeKey}
              extra={small && <div className="map-cards space-y-2 empty:hidden [&>.overlay]:w-full!"><LayerLegends data={data} /><CloudsKey data={data} /><SurgeMapKey data={data} variant="key" /><RoadsNote data={data} variant="key" /><FloodZonesKey data={data} variant="key" /></div>}
              className={cn("absolute z-40", !small ? "left-4 w-[min(436px,calc(100%-32px))] max-h-[calc(100%-var(--map-tools-top,150px)-16px)]" : "right-2.5 bottom-2.5 max-h-[calc(100%-var(--slab-h,0px)-20px)] w-[min(420px,calc(100%-20px))]")}
              style={!small ? { top: legendH + 24 } : undefined}
            />
            <Drawing open={tools.drawing} onClose={tools.toggleDrawing} map={map} wide={small} />

            {/* Over the map on a desktop: the legend (and the hidden column's card) along the top, the tools down the right. */}
            {desktop && (
              <>
                <div ref={legendRef} className={cn("pointer-events-none absolute z-[35] flex flex-wrap items-start justify-between gap-[12px]", short ? "inset-[12px]" : "top-[16px] right-[16px] left-[16px]")}>
                  <div className={cn("flex min-w-0 flex-wrap items-start gap-[12px]", short && "h-full flex-1 justify-between")}>
                    {hidden && <HiddenColumn opening={opening} mapped={mapped} count={data.alerts.ranked.length} onShow={() => showPanel(true)} className="max-h-full w-[360px] max-w-full shrink-0 overflow-y-auto" />}
                    {short ? (
                      !tools.drawing && !(on3d && archived) && <div {...MAP_OVERLAY} data-chrome className="on-frame map-card pointer-events-auto min-w-[200px] flex-1 px-3 pt-2 pb-1.5 max-w-[360px]">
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
                    {Move && <Move map={map ?? early} onTouch={touched} className="absolute right-full bottom-0 mr-2" />}
                    <ToolStrip map={map} early={early} tools={tools} onTouch={touched} line={line} />
                  </div>
                )}
              </>
            )}

            {/* The bar in one row leaves the scale out: then it's on the map, as on wider phones held sideways. */}
            {!desktop && oneRow && (
              <div {...MAP_OVERLAY} data-chrome className="on-frame map-card pointer-events-none absolute top-[calc(var(--slab-h,0px)+10px)] left-2.5 z-[33] w-[260px] px-3 pt-2 pb-1.5">
                {scale}
              </div>
            )}

            {toggleAll && !wanted && (
              <button type="button" {...MAP_OVERLAY} data-chrome aria-pressed={all} onClick={toggleAll} className="on-frame map-card absolute top-[calc(var(--slab-h,0px)+10px)] right-2.5 z-[34] min-h-[min(2.75rem,54px)] px-3.5 text-[min(0.875rem,18px)] font-semibold">
                {all ? t("Show less") : t("Show all")}
              </button>
            )}

            {/* Along the foot of the map: what belongs to the layers that are on. */}
            <div
              className={cn("pointer-events-none absolute z-[33] flex flex-wrap items-end justify-between gap-2", !small ? "right-[114px] bottom-[16px] left-[16px]" : "right-[10px] bottom-[10px] left-[10px]")}
              // Phones: above the sheet while it's half open.
              style={sheetOver || footUp ? { bottom: (sheetOver || footUp) + 10 } : undefined}
            >
              {/* A row of its own on a phone; beside the buttons where that would reach up to a warning, on the map or its slab. */}
              {!beside && says}
              <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                {beside && says}
                {!sheetOver && !(large && barCovered) && <div className="map-hint"><ColorHint data={data} moved={small ? map : null} /></div>}
                <MapNotes data={data} legends={!small} calm={!!calm && !wanted} led={!!opening.opening.storm || opening.opening.alerts.length > 0} onPickDate={pickDate} className="w-full" />
              </div>
              {small && (
                <div className={cn("ml-auto flex shrink-0 items-end gap-2", (sheetOver || left >= 0 || row > 55) && "flex-col")}>
                  {Move && <Move map={map ?? early} onTouch={touched} className="pointer-events-auto" />}
                  {/* Not in the zoom box, which is away on a calm map. */}
                  {tilts && (
                    <div {...MAP_OVERLAY} data-chrome className={cn("on-frame map-card pointer-events-auto overflow-hidden", frame.view && "max-[22.4rem]:hidden")}>
                      <ThreeDButton map={map} line={line} className={ZOOM_BUTTON} />
                    </div>
                  )}
                  <ZoomPair map={map} early={early} onTouch={touched} before={<WideViewButton {...wideView} icon className={ZOOM_BUTTON} />} hidden={zoomAway || (!!calm && !wanted)} className="pointer-events-auto" />
                </div>
              )}
            </div>

            <Archive
              open={tools.archive}
              timeZone={timeZone}
              onEvent={actions.showEvent}
              onClose={() => tools.setArchive(false)}
              className={cn("absolute z-40 max-h-[calc(100%-var(--slab-h,0px)-20px)]", !small ? "right-[106px] bottom-4 w-[min(360px,calc(100%-122px))]" : "right-2.5 bottom-2.5 w-[min(380px,calc(100%-20px))]")}
            />

            {/* Details, where the map has room for them beside the storm. */}
            {floating && (
              <div className="pointer-events-none absolute top-4 right-[106px] bottom-4 z-[36]" style={{ width: DETAIL_W }}>
                <FloatingDetail id={active && `${active.kind}-${active.id}`}>
                  {active && (
                    <DetailBox active={active}>
                      <SelectionDetail active={active} data={data} opening={opening} onFocus={actions.focusPoint} onClose={clearSelection} />
                    </DetailBox>
                  )}
                </FloatingDetail>
              </div>
            )}
          </div>
        </div>

        {!small ? (
          <div data-time-bar className="relative z-20 shrink-0">
            <DesktopTimeBar {...bar} columnWidth={panelOpen ? columnWidth : null} />
          </div>
        ) : (
          // Under the open sheet nothing here can be seen, so the keyboard doesn't go there either (the sheet has its own play button).
          <div ref={barRef} data-time-bar={oneRow ? "" : "scale"} inert={!desktop && detent !== "peek"} className="relative z-20 shrink-0">
            <PhoneTimeBar {...bar} more={barMore} onMore={onMore} row={oneRow} source={product.site?.icao} scale={scale} tools={{ key: keyButton, menu: <ToolsMenu map={map} tools={tools} /> }} />
          </div>
        )}
        {!desktop && (
          <>
            {/* The sheet's place at rest: the frame shows behind its round corners. */}
            <div aria-hidden className="on-frame shrink-0" style={{ height: sheet?.peek ?? sheetAtRest(coarse) }} />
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
              zoomAway={zoomAway}
              barCovered={barCovered}
              onDetent={setDetent}
              onOpen={openSheet}
              onLayout={setSheet}
            />
          </>
        )}

        <LoopExport playsTo={playsTo} data={data} map={map} open={tools.exporting} onClose={() => tools.setExporting(false)} noteClass={!desktop ? "bottom-[250px]" : short ? "bottom-[72px]" : "bottom-[124px]"} />
      </Page>
    </LoopProvider>
  );
}
