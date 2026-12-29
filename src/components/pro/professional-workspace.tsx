"use client";

import { BookOpen, History, Layers, PanelRightClose, PanelRightOpen, PictureInPicture2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForecast } from "@/hooks/queries";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useSharedLayer } from "@/hooks/use-layer-link";
import { useLiveCells } from "@/hooks/use-live-cells";
import { useMapAlerts } from "@/hooks/use-map-alerts";
import { useNow } from "@/hooks/use-now";
import { useLayersOffered, useShownLayers } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import type { LatLon } from "@/lib/geo";
import { TOUR, type TourStep } from "@/lib/pro/guide";
import { isSatellite, PRO_PRODUCTS, shownProduct } from "@/lib/pro/products";
import { meanCellMotion, motionFromText, resolveSrvMotion, stormMotion } from "@/lib/pro/storm-tools";
import { asStormMotion } from "@/lib/pro/wind/motion";
import { connectProLink, openPopout, PANEL_KEY, workspaceId, type PopoutKey, type ProLink, type ToolPoints } from "@/lib/pro/link";
import { loopLength } from "@/lib/pro/loop-length";
import { createProSync, setTimeline, syncTime, type SyncState } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { frameDelayMs, LEFT_MS, newestIsIn, nextPlayableIndex, stepIndex } from "@/lib/radar/playback";
import { getSite, nearestSites } from "@/lib/radar/site-utils";
import { paleOnes } from "@/lib/tvs-warned";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore, type RadarSettings } from "@/store/app-store";
import { holdDraft, lookAt, tidyDraft } from "@/store/layer-draft";
import { holdBegun } from "@/store/pro-held";
import { PANE_COUNT, useProStore, type Layout, type ProState } from "@/store/pro-store";
import { AlertDetail } from "../radar/alert-detail";
import { ArchivePicker } from "../radar/archive-picker";
import { cellOnlyRain } from "@/lib/storms-near";
import { useAtStorm, usePlaceWarned } from "./use-place-warned";
import { StormCellDetail } from "../radar/storm-detail";
import { AlertKindsPicker } from "../radar/alert-kinds";
import { Button, IconButton } from "../ui/button";
import { PanelBoundary } from "../ui/panel-boundary";
import { CrossSectionPanel } from "./cross-section-panel";
import { GuidePanel } from "./guide-panel";
import { GisManager } from "../map/gis-manager";
import { IbwInspector } from "./ibw-inspector";
import { LayersPart } from "./layers/layers-part";
import { Pane, PaneFailed } from "./pane";
import type { ToolShapes } from "./pane-layers";
import { ProProvider, type PaneProbe, type ProContext, type ToolActions } from "./pro-context";
import { ProTour, visibleSteps } from "./pro-tour";
import { ReadoutHud } from "./readout-hud";
import { MeteogramPanel } from "./meteogram-panel";
import { SoundingPanel } from "./sounding-panel";
import { VolumePanel } from "./volume-panel";
import { StormToolsPanel } from "./storm-tools-panel";
import { WarnGenPanel } from "./warngen-panel";
import { ProToolbar, TOOLS } from "./toolbar";
import { useProCaps } from "./use-pro-caps";

const GRID: Record<Layout, { cols: number; rows: number }> = { "1x1": { cols: 1, rows: 1 }, "1x2": { cols: 2, rows: 1 }, "2x2": { cols: 2, rows: 2 }, "3x3": { cols: 3, rows: 3 } };

/**
 * The Pro store's fields every window shares: the tool state, and every saved setting (each window
 * saves the whole store, so one it didn't share would put back its stale copy over the other's).
 */
const SHARED_FIELDS = ["panes", "site", "frames", "speed", "tool", "vector", "toaPoints", "warnDraft", "layerDraft", "layout", "guideButton", "volume3d", "meteogramModels", "meteogramEnsemble", "srvMotion", "dealias"] as const;

/** What Broadcast mode has to know about the panels' loop. */
export interface PanelLoop {
  playing: boolean;
  /** Epoch ms of the newest scan; null before there is one. */
  newest: number | null;
}

/**
 * Professional mode: an AWIPS II / CAVE-style workspace. Up to nine map
 * panels share one camera, one loop clock and one cursor through a vanilla
 * zustand store (lib/pro/sync.ts) that panes subscribe to imperatively, so
 * panning or looping a 3×3 grid costs no React renders. Around the grid: the
 * toolbar (layout, site, tools, loop), per-panel headers (product, tilt,
 * opacity, overlays), the cursor readout, and a side panel for the analysis
 * tools (sounding, cross-section, storm vector / time of arrival, warning
 * inspector).
 */
export function ProfessionalWorkspace({
  popout = null,
  workspace,
  onLoop,
  rotations = true,
}: {
  /** A pop-out window: the panel it shows (a pane id, or the analysis panel). */
  popout?: PopoutKey | null;
  /** The workspace this is: a pop-out's from its address, Broadcast mode's picture has its own. Else the tab's. */
  workspace?: string;
  /** Told whether the loop runs and when its newest scan is from (null before there is one): Broadcast mode's signs. */
  onLoop?: (loop: PanelLoop) => void;
  /** Whether panels with storm cells show radar-detected rotation: Broadcast mode has a switch of its own for it. */
  rotations?: boolean;
} = {}) {
  const t = useT();
  const [ws] = useState(() => workspace ?? workspaceId());
  const home = useAppStore((s) => s.location);
  const caps = useProCaps();
  const narrow = caps.narrow;
  const small = narrow || caps.short;
  const [sync] = useState(() => createProSync({ lng: home.lon, lat: home.lat, zoom: 6.4, source: "workspace" }));
  const [probes] = useState(() => new Map<string, PaneProbe>());

  const storedLayout = useProStore((s) => s.layout);
  const allPanes = useProStore((s) => s.panes);
  const frames = useProStore((s) => s.frames);
  const speed = useProStore((s) => s.speed);
  const tool = useProStore((s) => s.tool);
  const pinned = useProStore((s) => s.site);
  const vector = useProStore((s) => s.vector);
  const setVector = useProStore((s) => s.setVector);
  const toaPoints = useProStore((s) => s.toaPoints);
  const addToaPoint = useProStore((s) => s.addToaPoint);
  const clearToaPoints = useProStore((s) => s.clearToaPoints);
  const places = useAlertsStore((s) => s.places);
  const radar = useAppStore((s) => s.radar);
  const setRadar = useAppStore((s) => s.setRadar);

  // Phones get one or two panels: stacked upright, side by side on their side.
  const layout: Layout = small && (storedLayout === "2x2" || storedLayout === "3x3") ? "1x2" : storedLayout;
  const grid = narrow && layout === "1x2" ? { cols: 1, rows: 2 } : GRID[layout];
  // A saved product this device can't show (a Level II volume on a phone, a server product with no server) shows its nearest stand-in.
  const volume = caps.volume;
  const panes = useMemo(
    () =>
      allPanes.slice(0, PANE_COUNT[layout]).map((p) => {
        const product = shownProduct(p.product, { volume });
        return product === p.product ? p : { ...p, product };
      }),
    [allPanes, layout, volume],
  );
  // Panels that show a radar layer of someone's own instead (lib/pro/layers).
  const layers = useShownLayers(panes, volume);
  const layersOffered = useLayersOffered(volume);
  useEffect(() => (popout ? undefined : holdDraft()), [popout]);
  useEffect(() => void (popout || holdBegun()), [popout]);
  // Big grids and phones loop fewer frames (each frame is a full set of textures per panel).
  const loop = loopLength(frames, layout, caps.maxFrames);
  const frameCount = loop.count;
  // Panels shown in windows of their own (the workspace leaves their places empty).
  const [popped, setPopped] = useState<ReadonlySet<PopoutKey>>(() => new Set());
  // The time basis: the first radar panel shown here (satellite panels follow it); with every panel
  // in a window of its own, the first radar panel there, whose window then sets the timeline.
  const local = panes.filter((p) => !popped.has(p.id));
  const basisAway = !local.length;
  const followed = popped.size > 0;
  const lead = basisAway ? panes : local;
  const basisId = (lead.find((p) => layers.has(p.id) || !isSatellite(p.product)) ?? lead[0])!.id;
  // Pop-out: its panel sets the timeline (the workspace said so).
  const [isBasis, setIsBasis] = useState(false);

  const site = getSite(pinned) ?? nearestSites(home, 1)[0]!;

  // ── Shared overlays ───────────────────────────────────────────────────────
  // Storm-based warnings plus the picked hazard-map products (the same kinds as on the radar map), while a panel shows them.
  const warned = panes.some((p) => p.warnings);
  const mapped = useMapAlerts(warned);
  const { all: mapAlerts } = mapped;
  const alerts = useMemo(() => mapAlerts.filter((a) => a.geometry), [mapAlerts]);
  // Looking back at the archive: that moment stands in for now (and storm cells are live only).
  const archiveAt = useAppStore((s) => s.archiveAt);
  const liveNow = useNow();
  const now = archiveAt ?? liveNow;
  const placeWarned = usePlaceWarned(mapped, home, now, archiveAt != null);
  // Storm-relative velocity panels, and layers that need the storm's motion, default to the cells' mean motion.
  const moving = panes.some((p) => (layers.has(p.id) ? /\bstorm_wind\b|_before\b/.test(layers.get(p.id)!.code) : p.product === "vol-srv"));
  const { query: cellsQ, cells, known: knownCells, old: cellsOld } = useLiveCells(moving || panes.some((p) => p.cells));
  const timeZone = useForecast().data?.timezone;

  // ── Loop clock ────────────────────────────────────────────────────────────
  // Standing still: when someone last chose where (in any of the windows), and whether it goes on to the newest scan once that's in.
  const still = useRef({ since: 0, next: false });
  useEffect(
    () =>
      sync.subscribe((s, prev) => {
        if (!s.playing && s.timeline === prev.timeline && (s.index !== prev.index || prev.playing)) still.current = { since: Date.now(), next: false };
      }),
    [sync],
  );
  const onBasisFeed = useCallback(
    (list: RadarFrame[]) => {
      const { since, next } = still.current;
      still.current.next = setTimeline(sync, list.map((f) => f.time), { next, left: Date.now() - since > LEFT_MS });
    },
    [sync],
  );
  const onBasisStatus = useCallback(
    (st: BufferStatus) => {
      const { timeline } = sync.getState();
      const go = still.current.next && newestIsIn({ keys: timeline, live: timeline.length }, st.ready);
      // The clock doesn't wait for pictures that failed.
      sync.setState({ ready: st.ready.map((r, i) => r || st.failed[i]!), ...(go && { index: timeline.length - 1 }) });
    },
    [sync],
  );

  useEffect(() => {
    // Pop-outs follow the workspace's clock.
    if (popout) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      // Hidden, with no panel in another window: hold the frame, nobody's watching.
      if (document.hidden && !followed) {
        timer = setTimeout(tick, 1000);
        return;
      }
      const s = sync.getState();
      let delay = 400;
      if (s.playing && s.timeline.length > 1) {
        // Only step onto frames the time-basis panel has buffered.
        const next = nextPlayableIndex(s.index, s.ready.length === s.timeline.length ? s.ready : []);
        if (next !== s.index) sync.setState({ index: next });
        delay = frameDelayMs(next, s.timeline.length, speed);
      }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 400);
    return () => clearTimeout(timer);
  }, [sync, speed, popout, followed]);

  useEffect(() => {
    if (!onLoop) return;
    let before = "";
    const tell = ({ playing, timeline }: SyncState) => {
      const newest = timeline.at(-1) ?? null;
      // Every step of the loop comes by here.
      if (`${playing} ${newest}` === before) return;
      before = `${playing} ${newest}`;
      onLoop({ playing, newest });
    };
    tell(sync.getState());
    return sync.subscribe(tell);
  }, [sync, onLoop]);

  const step = useCallback(
    (d: number) => {
      const s = sync.getState();
      sync.setState({ playing: false, index: stepIndex(s.index, d, s.timeline.length) });
    },
    [sync],
  );
  const toggle = useCallback(() => sync.setState((s) => ({ playing: !s.playing })), [sync]);

  // ── Tools ─────────────────────────────────────────────────────────────────
  const [soundingAt, setSoundingAt] = useState<LatLon>({ lat: home.lat, lon: home.lon });
  const [xsect, setXsect] = useState<{ a: LatLon; b: LatLon | null } | null>(null);
  const [volumeAt, setVolumeAt] = useState<LatLon | null>(null);
  const volumeRadius = useProStore((s) => s.volume3d.radiusKm);
  const [selectedAlert, setSelectedAlert] = useState<string | null>(null);
  // In front of the warning, which stays picked: its motion may be the one storm-relative velocity takes out.
  const [selectedCell, setSelectedCell] = useState<string | null>(null);
  const made = cellsQ.data?.updated;
  const drawnCells = useMemo(() => paleOnes(cells, alerts, [], {}, made, now), [cells, alerts, made, now]);
  const activeCell = selectedCell ? knownCells.find((c) => c.id === selectedCell) : undefined;
  const atCell = useAtStorm(mapped, activeCell, now);
  // Gone from every radar's list: it doesn't open again by itself when it comes back.
  if (selectedCell && !activeCell && !cellsQ.isFetching) setSelectedCell(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  // The optional guide: its reference in the side panel, and the tour's stops while it runs.
  const [guideOpen, setGuideOpen] = useState(false);
  // Radar layers in the side panel, and the panel of the map that they're for.
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersPane, setLayersPane] = useState("");
  const [tourSteps, setTourSteps] = useState<TourStep[] | null>(null);

  // ── Other windows (panels popped out onto other monitors) ─────────────────
  const link = useRef<ProLink | null>(null);
  const toolPoints = useRef<ToolPoints>({ soundingAt, xsect, selectedAlert, selectedCell });
  /** The last tool points another window sent: not sent back. */
  const fromLink = useRef<Partial<ToolPoints>>({});
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const l = connectProLink({
      role: popout ? "popout" : "workspace",
      workspace: ws,
      key: popout ?? undefined,
      sync,
      store: {
        getState: () => useProStore.getState() as unknown as Record<string, unknown>,
        setState: (patch) => useProStore.setState(patch as Partial<ProState>),
        subscribe: (fn) => useProStore.subscribe((s, prev) => fn(s as unknown as Record<string, unknown>, prev as unknown as Record<string, unknown>)),
        fields: SHARED_FIELDS,
      },
      tools: {
        get: () => toolPoints.current,
        set: (patch) => {
          fromLink.current = { ...fromLink.current, ...patch };
          if (patch.soundingAt) setSoundingAt(patch.soundingAt);
          if ("xsect" in patch) setXsect(patch.xsect ?? null);
          if ("selectedAlert" in patch) setSelectedAlert(patch.selectedAlert ?? null);
          if ("selectedCell" in patch) setSelectedCell(patch.selectedCell ?? null);
        },
      },
      onPopouts: setPopped,
      // The workspace took this panel back.
      onRecall: () => window.close(),
      onBasis: setIsBasis,
    });
    link.current = l;
    // Say goodbye as the window goes, so the workspace takes the panel back at once.
    const bye = () => l.close();
    window.addEventListener("pagehide", bye);
    return () => {
      window.removeEventListener("pagehide", bye);
      l.close();
      link.current = null;
    };
  }, [popout, sync, ws]);
  // No panel shown here: the window holding the time-basis panel sets the timeline, so new scans keep coming.
  const awayBasis = !popout && basisAway ? basisId : null;
  useEffect(() => link.current?.setBasis(awayBasis), [awayBasis]);
  // Tell the other windows when a tool point changes here (not when it came from them).
  const linkStarted = useRef(false);
  useEffect(() => {
    toolPoints.current = { soundingAt, xsect, selectedAlert, selectedCell };
    if (!linkStarted.current) {
      linkStarted.current = true;
      return;
    }
    const r = fromLink.current;
    const patch: Partial<ToolPoints> = {};
    if (soundingAt !== r.soundingAt) patch.soundingAt = soundingAt;
    if (xsect !== r.xsect) patch.xsect = xsect;
    if (selectedAlert !== r.selectedAlert) patch.selectedAlert = selectedAlert;
    if (selectedCell !== r.selectedCell) patch.selectedCell = selectedCell;
    if (Object.keys(patch).length) link.current?.sendTools(patch);
  }, [soundingAt, xsect, selectedAlert, selectedCell]);
  const popOut = useCallback(
    (key: PopoutKey) => {
      openPopout(key, ws);
      // Shown as moved right away; if the window never opens, the panel comes back after a few seconds.
      link.current?.expect(key);
    },
    [ws],
  );
  const bringBack = useCallback((key: PopoutKey) => link.current?.recall(key), []);
  // Phones start with the maps uncovered; the panel opens when a tool needs it.
  const [panelOpen, setPanelOpen] = useState(!small);
  const toolRef = useRef(tool);
  useEffect(() => {
    toolRef.current = tool;
  });
  // Picking an analysis tool brings its panel up.
  useEffect(
    () =>
      useProStore.subscribe((s, prev) => {
        if (s.tool === prev.tool) return;
        setArchiveOpen(false);
        setGuideOpen(false);
        setLayersOpen(false);
        if (s.tool !== "inspect") setPanelOpen(true);
      }),
    [],
  );

  const tools = useMemo<ToolActions>(() => {
    /** What was picked on the map goes in the side panel. */
    const inspect = () => {
      setArchiveOpen(false);
      setGuideOpen(false);
      setLayersOpen(false);
      setPanelOpen(true);
    };
    return {
      sounding: (p) => {
        setSoundingAt(p);
        setPanelOpen(true);
      },
      xsect: (p) => {
        setXsect((prev) => (!prev || prev.b ? { a: p, b: null } : { a: prev.a, b: p }));
        setPanelOpen(true);
      },
      vector: (p) => {
        const at = { ...p, t: syncTime(sync.getState()) };
        const v = useProStore.getState().vector;
        setVector(!v || v.b ? { a: at, b: null } : { a: v.a, b: at });
        setPanelOpen(true);
      },
      toa: (p) => addToaPoint({ ...p, name: `${t("Point")} ${useProStore.getState().toaPoints.length + 1}` }),
      // Drag-me-to-storm: the first click places the storm, a second (on another frame) tracks it; then clicks are left alone.
      warngen: (p) => {
        const v = useProStore.getState().vector;
        const at = { ...p, t: syncTime(sync.getState()) };
        if (!v) setVector({ a: at, b: null });
        else if (!v.b) setVector({ a: v.a, b: at });
        setPanelOpen(true);
      },
      volume: (p) => {
        setVolumeAt(p);
        setPanelOpen(true);
      },
      selectAlert: (id) => {
        if (toolRef.current !== "inspect") return;
        setSelectedAlert(id);
        setSelectedCell(null);
        inspect();
      },
      selectCell: (id) => {
        if (toolRef.current !== "inspect") return;
        setSelectedCell(id);
        inspect();
      },
    };
  }, [sync, setVector, addToaPoint, t]);
  const openLayers = useCallback((pane: string) => {
    setLayersPane(pane);
    setLayersOpen(true);
    setArchiveOpen(false);
    setGuideOpen(false);
    setPanelOpen(true);
  }, []);
  const ctx = useMemo<ProContext>(() => ({ sync, probes, tools, followed: followed || !!popout, onAir: !!onLoop, openLayers: popout ? undefined : openLayers }), [sync, probes, tools, followed, popout, onLoop, openLayers]);
  // A layer from a link opens next to its picture; it's kept only when somebody says so.
  useEffect(() => {
    // On air nobody's link opens over the picture: it waits for the way back.
    if (popout || !layersOffered || onLoop) return;
    const take = () => {
      const { layer, close } = useSharedLayer.getState();
      if (!layer || !("code" in layer)) return;
      close();
      lookAt(basisId, layer.code);
      openLayers(basisId);
    };
    const start = setTimeout(take);
    const stop = useSharedLayer.subscribe(take);
    return () => {
      clearTimeout(start);
      stop();
    };
  }, [popout, layersOffered, onLoop, basisId, openLayers]);
  // A layer that was only opened, not changed, doesn't stay open behind the panel.
  useEffect(() => {
    if (!layersOpen && !popout) tidyDraft();
  }, [layersOpen, popout]);

  // Picking a kind of warning to draw also draws them, when no panel here does (lib/needs: what a setting can't be seen without).
  const pickKind = (patch: Partial<RadarSettings>) => {
    setRadar(patch);
    if (!warned) for (const p of panes) useProStore.getState().setPane(p.id, { warnings: true });
  };

  const motion = useMemo(() => (vector?.b ? stormMotion(vector.a, vector.b) : null), [vector]);
  const shapes = useMemo<ToolShapes>(
    () => ({
      sounding: tool === "sounding" || tool === "meteogram" ? soundingAt : null,
      xsect: tool === "xsect" ? xsect : null,
      vector: vector ? { a: vector.a, b: vector.b } : null,
      motion,
      toaPoints,
      showFan: !!motion,
      volume: tool === "volume" && volumeAt ? { at: volumeAt, radiusKm: volumeRadius } : null,
    }),
    [tool, soundingAt, xsect, vector, motion, toaPoints, volumeAt, volumeRadius],
  );
  // The storm motion Level II SRV panels take out (lib/pro/storm-tools `resolveSrvMotion`).
  const srvSetting = useProStore((s) => s.srvMotion);
  const srvAlert = selectedAlert ? alerts.find((a) => a.id === selectedAlert) : undefined;
  const cellMean = useMemo(() => meanCellMotion(cells, { lat: site.lat, lon: site.lon }), [cells, site.lat, site.lon]);
  const warning = useMemo(() => {
    // The warning's motion line: from its CAP parameters, else from its text.
    const typed = srvAlert && !srvAlert.motion ? motionFromText(srvAlert.description) : null;
    return srvAlert?.motion ? { towardDeg: srvAlert.motion.headingDeg, speedKt: srvAlert.motion.speedKt } : typed ? { towardDeg: (typed.fromDeg + 180) % 360, speedKt: typed.speedKt } : null;
  }, [srvAlert]);
  const srvFound = useMemo(() => resolveSrvMotion(srvSetting, { cells: cellMean, vector: motion, warning }), [srvSetting, cellMean, motion, warning]);
  // One object while the rounded motion stays the same, so panels don't decode again for nothing.
  const srvKey = srvFound ? `${Math.round(srvFound.towardDeg) % 360}|${Math.round(srvFound.speedKt)}|${srvFound.source}` : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const srv = useMemo(() => srvFound, [srvKey]);
  // For the wind inside a storm (the 3D view), where one that was drawn counts first, but only for its own storm: so it's not in here.
  const knownMotion = useMemo(() => {
    const m = resolveSrvMotion(srvSetting, { cells: cellMean, warning });
    // Rounded, so it isn't worked out again for every little change of the cells.
    return asStormMotion(m && { towardDeg: Math.round(m.towardDeg), speedKt: Math.round(m.speedKt) });
  }, [srvSetting, cellMean, warning]);
  const arrivalPoints = useMemo(() => [{ lat: home.lat, lon: home.lon, name: home.name }, ...places.map((p) => ({ lat: p.lat, lon: p.lon, name: p.name })), ...toaPoints], [home, places, toaPoints]);
  const activeAlert = selectedAlert ? alerts.find((a) => a.id === selectedAlert) : undefined;

  useHotkeys({
    " ": (e) => {
      e.preventDefault();
      toggle();
    },
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    Escape: () => (activeCell ? setSelectedCell(null) : setSelectedAlert(null)),
  });

  const toolDef = TOOLS.find((x) => x.id === tool)!;
  const openArchive = useCallback(() => {
    setArchiveOpen(true);
    setGuideOpen(false);
    setLayersOpen(false);
    setPanelOpen(true);
  }, []);
  const openGuide = useCallback(() => {
    setGuideOpen(true);
    setArchiveOpen(false);
    setLayersOpen(false);
    setPanelOpen(true);
  }, []);
  const panel = (() => {
    if (layersOpen && layersOffered)
      return (
        <LayersPart
          pane={layersPane}
          panes={panes.map((p, i) => ({ id: p.id, n: i + 1, label: layers.get(p.id)?.name ?? t(PRO_PRODUCTS[p.product].label) }))}
          shown={layers}
          onPane={setLayersPane}
        />
      );
    if (guideOpen)
      return (
        <GuidePanel
          onTour={() => setTourSteps(visibleSteps(TOUR))}
          onHide={() => {
            useProStore.getState().setGuideButton(false);
            setGuideOpen(false);
          }}
        />
      );
    if (archiveOpen)
      return (
        <ArchivePicker
          className="p-3"
          timeZone={timeZone}
          onEvent={(e) => {
            // The storm's radar, centred on it.
            useProStore.getState().setSite(e.site);
            sync.setState({ camera: { lng: e.lon, lat: e.lat, zoom: 8, source: "workspace" } });
          }}
        />
      );
    // The model and WarnGen only know the present.
    const liveOnly = archiveAt != null && <p className="m-3 mb-0 rounded-[4px] bg-caution/15 p-2 text-[12px] text-ink">{t("Model data is today's, not the archive's.")}</p>;
    if (tool === "sounding")
      return (
        <>
          {liveOnly}
          <SoundingPanel point={soundingAt} motion={motion} />
        </>
      );
    if (tool === "meteogram")
      return (
        <>
          {liveOnly}
          <MeteogramPanel point={soundingAt} timeZone={timeZone} />
        </>
      );
    if (tool === "xsect")
      return (
        <>
          {liveOnly}
          {xsect?.b ? <CrossSectionPanel a={xsect.a} b={xsect.b} /> : <p className="p-3 text-[12px] text-ink-2">{t(xsect ? "Now click the end point (A′)." : "Click the start point (A) on any panel.")}</p>}
        </>
      );
    if (tool === "volume") return <VolumePanel point={volumeAt} site={site} until={archiveAt} marked={motion} known={knownMotion} onPoint={setVolumeAt} />;
    if (tool === "warngen") return archiveAt != null ? <p className="p-3 text-[12px] text-ink-2">{t("WarnGen works on live radar only.")}</p> : <WarnGenPanel timeZone={timeZone} />;
    if (tool === "vector" || tool === "toa")
      return (
        <StormToolsPanel
          motion={motion}
          picking={!vector ? 0 : vector.b ? 2 : 1}
          points={arrivalPoints}
          now={now}
          timeZone={timeZone}
          onReset={() => setVector(null)}
          onClearPoints={clearToaPoints}
        />
      );
    if (activeCell) return <StormCellDetail cell={paleOnes([activeCell], alerts, [], {}, cellsQ.data?.updated, now)[0]!} cells={drawnCells} soft={cellOnlyRain(home, mapped.drawn, now, placeWarned.warned)(activeCell)} warned={placeWarned.warned} at={atCell} now={now} timeZone={timeZone} location={home} onSelect={(c) => tools.selectCell(c.id)} onClose={() => setSelectedCell(null)} className="p-3" />;
    if (activeAlert)
      // Storm-based NWS warnings carry IBW tags; everything else (watches, advisories, discussions, other countries) gets the plain text.
      return !activeAlert.area && !activeAlert.lean && (activeAlert.source ?? "nws") === "nws" ? (
        <IbwInspector alert={activeAlert} at={now} timeZone={timeZone} onClose={() => setSelectedAlert(null)} />
      ) : (
        <AlertDetail alert={activeAlert} own={placeWarned.isOwn(activeAlert.id)} now={now} timeZone={timeZone} onClose={() => setSelectedAlert(null)} className="p-3" />
      );
    return (
      <div className="space-y-3 p-3">
        <p className="text-[12px] text-ink-2">{t("Click a warning polygon to inspect its impact-based tags, or a storm cell or rotation triangle for its details. Pick a tool above for soundings, cross-sections and storm tracking.")}</p>
        <div className="space-y-1.5 pointer-coarse:[&_[role=checkbox]]:h-11">
          <p className="text-[11px] font-semibold text-ink-2">{t(warned ? "Storm-based warnings always show. Also draw:" : "Warnings are off in the panels here. Picking a kind turns them back on.")}</p>
          <AlertKindsPicker settings={radar} waiting={!warned} onChange={pickKind} compact />
        </div>
        <details className="group border-t border-line pt-2.5">
          <summary className="cursor-pointer list-none text-[12px] font-semibold text-ink-2 pointer-coarse:py-3.5 [&::-webkit-details-marker]:hidden">
            <span className="mr-1 inline-block text-ink-2 transition-transform group-open:rotate-90" aria-hidden>
              ›
            </span>
            {t("Your layers")}
          </summary>
          <div className="pt-2">
            <GisManager />
          </div>
        </details>
      </div>
    );
  })();
  const vectorSameTime = vector?.b && !motion;
  const panelTitle = t(layersOpen ? "My radar layers" : guideOpen ? "Guide" : archiveOpen ? "Radar archive" : activeCell && tool === "inspect" ? "Radar storm cell" : activeAlert && tool === "inspect" ? "Warning inspector" : toolDef.label);
  const panelBody = (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {vectorSameTime && <p className="m-3 mb-0 rounded-[4px] bg-caution/15 p-2 text-[12px] text-ink">{t("Both clicks were on the same frame. Step the loop, then click the storm again.")}</p>}
      <PanelBoundary name="pro-tool-panel" resetKey={layersOpen ? "layers" : guideOpen ? "guide" : archiveOpen ? "archive" : tool}>
        {panel}
      </PanelBoundary>
    </div>
  );
  const paneProps = { site: site.icao, frameCount, caps, tool, alerts, selectedAlert, cells: drawnCells, cellsOld, selectedCell, rotations, shapes, home, srv };
  const layerOf = (id: string) => layers.get(id) ?? null;

  // ── A pop-out window: one panel, kept in step with the workspace ──────────
  if (popout) {
    const index = allPanes.findIndex((p) => p.id === popout);
    const config = index >= 0 ? allPanes[index]! : null;
    const shown = config ? { ...config, product: shownProduct(config.product, { volume }) } : null;
    const shownLayer = shown && layerOf(shown.id);
    return (
      <ProProvider value={ctx}>
        <div className="absolute inset-0 flex flex-col bg-canvas">
          {popout === PANEL_KEY ? (
            <>
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                <toolDef.Icon className="size-4 text-ink-2" aria-hidden />
                <h1 className="flex-1 text-[13px] font-semibold text-ink">{panelTitle}</h1>
              </div>
              {panelBody}
            </>
          ) : shown ? (
            <>
              <div className="relative grid min-h-0 flex-1">
                <PanelBoundary name={`pro-pane-${shown.id}`} resetKey={`${shown.product} ${shown.layer ?? ""}`} fallback={(retry) => <PaneFailed config={shown} n={index + 1} layer={shownLayer} compact={false} caps={caps} onRetry={retry} />}>
                  <Pane config={shown} n={index + 1} {...paneProps} layer={shownLayer} basis={isBasis} compact={false} onBasisFeed={onBasisFeed} onBasisStatus={onBasisStatus} />
                </PanelBoundary>
              </div>
              <ReadoutHud site={site} />
            </>
          ) : (
            <p className="m-auto text-[13px] text-ink-2">{t("This panel isn't in the workspace any more.")}</p>
          )}
        </div>
      </ProProvider>
    );
  }

  const panelAway = popped.has(PANEL_KEY);
  return (
    <ProProvider value={ctx}>
      <div className="absolute inset-0 flex flex-col bg-canvas">
        <ProToolbar site={site} loop={loop} onStep={step} onToggle={toggle} narrow={small} timeZone={timeZone} onArchive={openArchive} onGuide={openGuide}>
          {panelAway && !layersOpen ? (
            <IconButton size="sm" label={t("Bring the panel back from its window")} onClick={() => bringBack(PANEL_KEY)}>
              <PanelRightOpen className="size-4" aria-hidden />
            </IconButton>
          ) : (
            !panelOpen && (
              <IconButton size="sm" label={t("Show panel")} onClick={() => setPanelOpen(true)}>
                <PanelRightOpen className="size-4" aria-hidden />
              </IconButton>
            )
          )}
        </ProToolbar>
        <div className="relative flex min-h-0 flex-1 max-lg:portrait:flex-col">
          <div
            className="grid min-h-0 min-w-0 flex-1 gap-px bg-line"
            style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }}
          >
            {panes.map((p, i) =>
              popped.has(p.id) ? (
                <div key={p.id} className="grid place-items-center bg-canvas p-4 text-center">
                  <div className="space-y-2">
                    <p className="text-[12px] text-ink-2">{t("Panel {n} is open in another window.", { n: i + 1 })}</p>
                    <Button size="sm" onClick={() => bringBack(p.id)}>
                      {t("Bring it back")}
                    </Button>
                  </div>
                </div>
              ) : (
                <PanelBoundary
                  key={p.id}
                  name={`pro-pane-${p.id}`}
                  resetKey={`${p.product} ${p.layer ?? ""}`}
                  fallback={(retry) => <PaneFailed config={p} n={i + 1} layer={layerOf(p.id)} compact={layout === "3x3"} caps={caps} onRetry={retry} />}
                >
                  <Pane
                    config={p}
                    n={i + 1}
                    {...paneProps}
                    layer={layerOf(p.id)}
                    editing={layersOpen && !!layers.get(p.id)?.draft}
                    basis={p.id === basisId}
                    compact={layout === "3x3"}
                    onBasisFeed={onBasisFeed}
                    onBasisStatus={onBasisStatus}
                    onPopOut={narrow ? undefined : () => popOut(p.id)}
                  />
                </PanelBoundary>
              ),
            )}
          </div>
          {panelOpen && (!panelAway || layersOpen) && (
            <aside
              data-tour="panel"
              className={cn(
                "flex min-h-0 flex-col border-line bg-surface-1",
                narrow ? "absolute inset-x-0 bottom-0 z-20 max-h-[60%] border-t shadow-2xl" : // Beside the panels; under them on an upright tablet, where a column would leave them too narrow to read.
                    "w-[340px] shrink-0 border-l max-lg:portrait:h-[38%] max-lg:portrait:w-full max-lg:portrait:border-t max-lg:portrait:border-l-0 xl:w-[380px]",
              )}
            >
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                {layersOpen ? (
                  <Layers className="size-4 text-ink-2" aria-hidden />
                ) : guideOpen ? (
                  <BookOpen className="size-4 text-ink-2" aria-hidden />
                ) : archiveOpen ? (
                  <History className="size-4 text-ink-2" aria-hidden />
                ) : (
                  <toolDef.Icon className="size-4 text-ink-2" aria-hidden />
                )}
                <h2 className="flex-1 text-[13px] font-semibold text-ink">{panelTitle}</h2>
                {!narrow && !archiveOpen && !guideOpen && !layersOpen && (
                  <IconButton size="sm" label={t("Open the panel in a new window")} onClick={() => popOut(PANEL_KEY)}>
                    <PictureInPicture2 className="size-4" aria-hidden />
                  </IconButton>
                )}
                <IconButton
                  size="sm"
                  label={t("Hide panel")}
                  onClick={() => {
                    setPanelOpen(false);
                    setArchiveOpen(false);
                    setGuideOpen(false);
                    setLayersOpen(false);
                  }}
                >
                  <PanelRightClose className="size-4" aria-hidden />
                </IconButton>
              </div>
              {panelBody}
            </aside>
          )}
        </div>
        <ReadoutHud site={site} />
        {tourSteps && <ProTour steps={tourSteps} onClose={() => setTourSteps(null)} />}
      </div>
    </ProProvider>
  );
}
