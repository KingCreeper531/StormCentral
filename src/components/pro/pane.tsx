"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { layerAt } from "@/lib/pro/layers/client";
import { NO_DATA_WORDS, ruleText } from "@/lib/pro/layers/words";
import { isSatellite, PRO_PRODUCTS } from "@/lib/pro/products";
import { decodedValueAt } from "@/lib/pro/nexrad/client";
import { formatDecoded, scaleForTiles } from "@/lib/pro/scales";
import type { ResolvedSrvMotion } from "@/lib/pro/storm-tools";
import { frameAt, syncTime } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { AbroadWord, LostWord } from "./abroad-word";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { FAMILIES, legendGradient } from "@/lib/radar/products";
import { getSite } from "@/lib/radar/site-utils";
import { useAppStore } from "@/store/app-store";
import { editLayer, showLayer, useLayerSeen, type ShownLayer } from "@/store/layer-draft";
import { useProStore, type PaneConfig, type ProTool } from "@/store/pro-store";
import { tvsCells } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import { MapView } from "../map/map-view";
import { SatelliteMapLayer } from "../map/layers/satellite-map-layer";
import { GisLayers } from "../map/layers/gis-layers";
import { RangeRingsLayer } from "../map/layers/range-rings-layer";
import { StreetLinesLayer } from "../map/layers/street-lines-layer";
import { StormCellsLayer } from "../map/layers/storm-cells-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { UserMarker } from "../map/layers/user-marker";
import { LayerPart } from "../map/layers/layer-part";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { Button } from "../ui/button";
import { EMPTY_FEED, FrameSource, useTrailFrames, type PaneFeed } from "./frame-sources";
import { LayerLegend } from "./layers/layer-legend";
import { CameraSync, CursorSync, ProFrames, ToolClicks, ToolOverlay, type ToolShapes } from "./pane-layers";
import { PaneHeader } from "./pane-header";
import { PaneNotes } from "./pane-notes";
import { usePro } from "./pro-context";
import { TdsLayer } from "./tds-layer";
import { WarnGenOverlay } from "./warngen-overlay";
import type { ProCaps } from "./use-pro-caps";

const floodTicks = () => import("../map/layers/flood-ticks").then((m) => m.FloodTicks);

const NO_DEBRIS: readonly LatLon[] = [];

interface Props {
  config: PaneConfig;
  /** 1-based position, shown as "P1". */
  n: number;
  site: string;
  frameCount: number;
  /** This pane is the loop's time basis. */
  basis: boolean;
  tool: ProTool;
  alerts: WeatherAlert[];
  selectedAlert: string | null;
  cells: readonly StormCell[];
  /** When the list of them was made that is too old to draw (hooks/use-live-cells). */
  cellsOld?: number | null;
  selectedCell: string | null;
  /** Whether radar-detected rotations get their triangle, with the storm cells: not where Broadcast mode leaves them out. */
  rotations: boolean;
  shapes: ToolShapes;
  home: { lat: number; lon: number };
  compact: boolean;
  caps: ProCaps;
  /** The radar layer shown in place of its product. */
  layer: ShownLayer | null;
  /** The side panel is open on that layer. */
  editing?: boolean;
  /** The storm motion Level II storm-relative velocity takes out. */
  srv: ResolvedSrvMotion | null;
  onBasisFeed: (frames: RadarFrame[]) => void;
  onBasisStatus: (s: BufferStatus) => void;
  /** Move this panel to a window of its own. */
  onPopOut?: () => void;
}

/**
 * One panel of the workspace: its own MapLibre map, kept in lock-step with
 * the others through the sync bus (camera, loop clock, cursor).
 */
export const Pane = memo(function Pane({ config, n, site, frameCount, basis, tool, alerts, selectedAlert, cells, cellsOld, selectedCell, rotations, shapes, home, compact, caps, layer, editing = false, srv, onBasisFeed, onBasisStatus, onPopOut }: Props) {
  const t = useT();
  const { probes, tools, sync, openLayers } = usePro();
  const [feed, setFeed] = useState<PaneFeed>(EMPTY_FEED);
  const [pictures, setPictures] = useState<BufferStatus | null>(null);
  const [bare, setBare] = useState<BufferStatus["bare"]>();
  // Mostly nothing is missing: then the panel isn't drawn anew for it.
  const onBare = useCallback((s: BufferStatus) => setBare((was) => (was?.size || s.bare?.size ? s.bare : was)), []);
  const crosshair = useRef<HTMLDivElement>(null);
  const map = useRef<{ getZoom(): number } | null>(null);
  const def = PRO_PRODUCTS[config.product];
  const oneRadar = ["site", "l2", "l3"].includes(def.kind);
  const archived = useAppStore((s) => s.archiveAt != null);
  const ringStep = useAppStore((s) => s.radar.ringStep);
  const ringSpokes = useAppStore((s) => s.radar.ringSpokes);
  const unit = useAppStore((s) => s.units.distance);
  const safeColors = useAppStore((s) => s.radar.safeColors);
  const ringSite = config.rings ? getSite(config.site ?? site) : undefined;

  const onFeed = useCallback((f: PaneFeed) => setFeed(f), []);

  // The basis pane's frames are the loop's timeline.
  useEffect(() => {
    if (basis) onBasisFeed(feed.frames);
  }, [basis, feed.frames, onBasisFeed]);

  // Max value trails, for decoded radar: they start over when the site, product or tilt of the frames changes.
  const trailKey = (config.trail && feed.scaleId !== "hc" && feed.of) || null;
  const shown = useTrailFrames(feed.frames, trailKey, feed.scaleId === "vel" || feed.scaleId === "nrot", feed.scale);

  // Register with the cursor readout.
  const label = `P${n} ${layer ? layer.name : def.short}${feed.tilt ? ` ${feed.tilt.angle}°` : ""}${trailKey ? ` ${t("max")}` : ""}`;
  useEffect(() => {
    const { family, scale: feedScale, decoded, layer: loop } = feed;
    const frames = shown;
    const times = frames.map((f) => f.time);
    probes.set(config.id, {
      label,
      family,
      frame: () => frames[frameAt(times, syncTime(sync.getState()))] ?? null,
      zoom: () => map.current?.getZoom() ?? 6,
      scale: (frame) => feedScale ?? scaleForTiles(frame.tileUrl, family),
      // Decoded radar: the exact gate value, from the sweep the frame draws (in whatever colour table).
      // A radar layer: which of its rules the gate got.
      exact: loop
        ? (frame, lat, lon) => {
            const shown = loop.pictures.get(frame.id);
            const at = shown ? layerAt(shown.picture, lat, lon) : null;
            if (at === "no-data") return t(NO_DATA_WORDS);
            const rule = at ? shown?.info.rules[at.rule] : null;
            if (!at || !rule) return t("nothing matched");
            // A rule before it can't be told there, so it might not be the right color.
            return at.sure ? ruleText(t, rule) : t("{what} (not enough radar data)", { what: ruleText(t, rule) });
          }
        : decoded && feedScale
          ? (frame, lat, lon) => {
              const r = frame.sweep ? decodedValueAt(frame.sweep.sweep, lat, lon) : null;
              if (!r) return null;
              if (r.special) return r.special;
              return r.value == null ? "" : formatDecoded(feedScale, r.value, t);
            }
          : undefined,
    });
    return () => {
      probes.delete(config.id);
    };
  }, [probes, config.id, label, feed, shown, sync, t]);

  const crisp = feed.decoded || (def.kind === "site" && FAMILIES[def.family].crisp);
  // The colour bar for whatever drew the frames (NOAA and IEM tiles use different ramps).
  const firstUrl = feed.frames[0]?.tileUrl;
  const scale = feed.scale ?? (firstUrl ? scaleForTiles(firstUrl, feed.family) : null);
  // The side panel tells how much the layer that's being made matches.
  const draftId = layer?.draft ? layer.id : null;
  useEffect(() => {
    if (draftId) useLayerSeen.setState({ id: draftId, loop: feed.layer ?? null });
  }, [draftId, feed.layer]);
  const onScreen = useCallback(() => syncTime(sync.getState()), [sync]);
  const normal = () => {
    showLayer(config.id, null);
    // Normal radar, whatever the panel showed before the layer.
    if (isSatellite(config.product)) useProStore.getState().setPane(config.id, { product: "ref" });
  };
  const edit = () => {
    if (!layer) return;
    if (!layer.draft) editLayer(config.id, layer.id, t);
    openLayers?.(config.id);
  };
  const detections = useMemo(() => tvsCells(cells), [cells]);
  // The debris of the newest scan, when the storm cells are from too: the triangles don't move while the loop runs.
  const { marks } = feed;
  const debris = useMemo(() => marks?.get(shown.at(-1)?.time ?? 0) ?? NO_DEBRIS, [marks, shown]);
  const selectAlert = useCallback((id: string) => tools.selectAlert(id), [tools]);
  const selectCell = useCallback((id: string) => tools.selectCell(id), [tools]);

  return (
    // A size container: the header and its settings fit themselves to the panel.
    // The map's own zoom buttons go when a panel is too low for them and its settings button (very large page zoom); the wheel and + and - still zoom.
    <div className="relative min-h-0 min-w-0 overflow-hidden bg-canvas [container-type:size] [&_.maplibregl-ctrl-group]:[@container_(height<130px)]:hidden">
      <FrameSource product={config.product} site={config.site ?? site} tilt={config.tilt} elev={config.elev} frameCount={frameCount} basis={basis} caps={caps} srv={srv} onFeed={onFeed} layer={layer} place={home} first={onScreen} />
      <MapView center={home} zoom={6.2} follow={false} onReady={(m) => (map.current = m)}>
        {config.satelliteMap && <SatelliteMapLayer />}
        <StreetLinesLayer />
        <CameraSync paneId={config.id} />
        <CursorSync paneId={config.id} crosshair={crosshair} />
        <ProFrames frames={shown} opacity={config.opacity} crisp={crisp} onStatus={basis ? onBasisStatus : undefined} onPictures={def.kind === "intl" ? setPictures : isSatellite(config.product) ? undefined : onBare} />
        {config.warnings && <WarningsLayer alerts={alerts} selectedId={selectedAlert} onSelect={selectAlert} />}
        <LayerPart load={floodTicks} on={config.warnings && safeColors} props={{ alerts }} />
        {config.cells && <StormCellsLayer cells={cells} triangles={rotations} selectedId={selectedCell} onSelect={selectCell} />}
        {config.cells && rotations && <TvsLayer detections={detections} place={home} debris={debris} selectedId={selectedCell} onSelect={selectCell} />}
        <GisLayers />
        {ringSite && <RangeRingsLayer center={ringSite} step={ringStep} unit={unit} spokes={ringSpokes} />}
        <ToolOverlay shapes={shapes} />
        {tool === "warngen" && <WarnGenOverlay />}
        <ToolClicks tool={tool} />
        <UserMarker lat={home.lat} lon={home.lon} />
        {marks && <TdsLayer frames={shown} marks={marks} />}
      </MapView>
      {/* Where the pointer is in another pane. */}
      <div ref={crosshair} aria-hidden className="pointer-events-none absolute top-0 left-0 z-[5] hidden">
        <div className="absolute -top-3 left-[-0.5px] h-6 w-px bg-white mix-blend-difference" />
        <div className="absolute -left-3 top-[-0.5px] h-px w-6 bg-white mix-blend-difference" />
      </div>
      <PaneHeader config={config} n={n} feed={feed} basis={basis} compact={compact} volume={caps.volume} layer={layer} srv={srv} onPopOut={onPopOut} />
      {layer && <LayerLegend layer={layer} feed={feed} onNormal={normal} onEdit={openLayers && !editing ? edit : undefined} />}
      {!layer && scale && scale.stops.length > 1 && (
        <div data-tour="pane-legend" className="pointer-events-none absolute bottom-1.5 left-1.5 z-[5] w-36 rounded-[4px] bg-canvas/80 px-1.5 py-1 font-mono text-[9px] text-ink-2 backdrop-blur-sm">
          <div className="h-1.5 rounded-[2px]" style={{ background: legendGradient(scale.stops) }} />
          <div className="mt-0.5 flex justify-between">
            <span>{scale.stops[0]!.value.toFixed(scale.decimals)}</span>
            <span>{scale.unit}</span>
            <span>{scale.stops.at(-1)!.value.toFixed(scale.decimals)}</span>
          </div>
        </div>
      )}
      <PaneNotes photos={config.satelliteMap} scan={!layer && !isSatellite(config.product)} frames={shown} oneRadar={oneRadar} radar={(layer || oneRadar) && !archived ? (config.site ?? site) : null} alerts={alerts} cellsOld={config.cells ? cellsOld : null} />
      {!layer && def.kind === "intl" && !feed.empty && <AbroadWord frames={shown} status={pictures} />}
      {!layer && def.kind !== "intl" && !isSatellite(config.product) && <LostWord frames={shown} bare={bare} />}
      {!layer && (feed.empty || (feed.loading && !feed.frames.length)) && (
        <div className={cn("pointer-events-none absolute inset-x-0 bottom-3 z-[5] text-center text-[11px]", feed.empty ? "text-caution" : "text-ink-2")}>
          {feed.note
            ? t(feed.note)
            : feed.missing
            ? t("{product} isn't available for {site} right now", { site: config.site ?? site, product: t(def.label) })
            : feed.empty
              ? t("{product}: no data right now", { product: t(def.label) })
              : t("Loading")}
        </div>
      )}
    </div>
  );
});

/** In place of a panel that crashed: its menus still work, so another product can be picked, and it can be tried again. */
export function PaneFailed({ config, n, layer, compact, caps, onRetry }: Pick<Props, "config" | "n" | "layer" | "compact" | "caps"> & { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="relative grid min-h-0 min-w-0 place-items-center overflow-hidden bg-canvas p-4 text-center [container-type:size]">
      <div className="space-y-2">
        <p className="text-[12px] text-ink-2">{t("This panel stopped working. Try again, or pick another product.")}</p>
        <Button size="sm" onClick={onRetry}>
          {t("Try again")}
        </Button>
      </div>
      <PaneHeader config={config} n={n} feed={EMPTY_FEED} basis={false} compact={compact} volume={caps.volume} layer={layer} srv={null} />
    </div>
  );
}
