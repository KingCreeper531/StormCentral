"use client";

import dynamic from "next/dynamic";
import { memo, useEffect, useMemo } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { useFormat } from "@/hooks/use-format";
import { usePart } from "@/hooks/use-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { useSafeLoop } from "@/hooks/use-safe-loop";
import { BROADCAST_EVENTS } from "@/lib/broadcast/warnings";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { cellSeverity } from "@/lib/feeds/storm-parse";
import type { Insets } from "@/lib/map-labels";
import type { StormMark } from "@/lib/map-marks";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { SHOWN_KINDS } from "@/lib/places/places";
import { tvsCells, type TvsDetection } from "@/lib/tvs-marks";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { FAMILIES } from "@/lib/radar/products";
import { calmPosts, calmReports, calmRotations, calmSigns, type CalmMap } from "@/lib/radar/calm";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { satelliteTimes } from "@/lib/radar/satellite";
import type { RadarSettings } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { clearOwnMap, setOwnMap } from "@/store/own-map-store";
import { DrawingLayer } from "../draw/drawing-layer";
import { AviationLayer } from "../map/layers/aviation-layer";
import { BuoysLayer } from "../map/layers/buoys-layer";
import { ChasersLayer } from "../map/layers/chasers-layer";
import { FloodLayer } from "../map/layers/flood-layer";
import { GisLayers } from "../map/layers/gis-layers";
import { IntlRadarLayers } from "../map/layers/intl-radar-layer";
import { LightningLayer } from "../map/layers/lightning-layer";
import { ModelFieldLayer } from "../map/layers/model-field-layer";
import { PanelBoundary } from "../ui/panel-boundary";
import { AutoOutlookLayer } from "../map/layers/auto-outlook-layer";
import { OutlookLayer } from "../map/layers/outlook-layer";
import { BesideRadarLayers } from "../map/layers/beside-radar-layer";
import { RadarLayer } from "../map/layers/radar-layer";
import { RangeRingsLayer } from "../map/layers/range-rings-layer";
import { ReportsLayer } from "../map/layers/reports-layer";
import { SatelliteLayer } from "../map/layers/satellite-layer";
import { SatelliteMapLayer } from "../map/layers/satellite-map-layer";
import { Signs } from "../map/layers/signs";
import { SitesLayer } from "../map/layers/sites-layer";
import { SnowLayer } from "../map/layers/snow-layer";
import { StormCellsLayer } from "../map/layers/storm-cells-layer";
import { StormMarksLayer } from "../map/layers/storm-marks-layer";
import { StormPathLayer } from "../map/layers/storm-path-layer";
import { StormReportsLayer } from "../map/layers/storm-reports-layer";
import { StreetLinesLayer } from "../map/layers/street-lines-layer";
import { TropicalLayer } from "../map/layers/tropical-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { UserMarker } from "../map/layers/user-marker";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { WavesLayer } from "../map/layers/waves-layer";
import { WebcamsLayer } from "../map/layers/webcams-layer";
import { MapView } from "../map/map-view";
import { MeasureTool } from "../map/measure-tool";
import { useLoop } from "./loop-context";
import { useJoinedStatus } from "./own-map";
import type { Selection, SelectionKind } from "./radar-selection";
import { trueTime } from "@/lib/feeds/true-time";
import { LSR_HOURS, type RadarData } from "./use-radar-data";

/* ---------- the layers that follow the loop: only these are drawn again with each frame ---------- */

function LoopSatellite({ data }: { data: RadarData }) {
  const { loop, setSatImage } = useLoop();
  const band = data.layers.satellite;
  // There's no imagery of the future: it holds the newest scan's image while forecast frames play.
  const sat = satelliteTimes(loop.drawn.frames, loop.drawn.index, data.now);
  return band === "off" ? null : <SatelliteLayer band={band} times={sat.times} current={sat.current} onImage={setSatImage} />;
}

const ownRadarMap = () => import("../map/layers/joined-radar-layer").then((m) => m.JoinedRadarLayer);

/** Our own radar map. Its code comes when somebody switches it on; until then the map says it's loading. */
function OwnRadarMap(props: React.ComponentProps<Awaited<ReturnType<typeof ownRadarMap>>>) {
  const { Part } = usePart(ownRadarMap);
  useEffect(() => {
    if (Part) return;
    setOwnMap({ state: "loading" });
    return clearOwnMap;
  }, [Part]);
  return Part ? <Part {...props} /> : null;
}

function LoopRadar({ data, broadcasting }: { data: RadarData; broadcasting: boolean }) {
  const { loop } = useLoop();
  const { radar, product, layers, bbox, archived } = data;
  const { onPictures, onScans } = useJoinedStatus(loop.onStatus);
  const { frames, index } = loop.drawn;
  // Viewers get the usual colours, whatever the presenter reads best.
  const painted = useSafeLoop(loop, product.family, broadcasting);
  const safe = useSafeColors() && !broadcasting;
  // Other countries' radar is matched to the loop's observed scans (forecast frames get none).
  const loopTimes = useMemo(() => frames.map((f) => (f.forecast ? Number.NaN : f.time)), [frames]);
  const view = useMemo<[number, number, number, number] | null>(() => (bbox ? [bbox.west, bbox.south, bbox.east, bbox.north] : null), [bbox]);
  return (
    <>
      {layers.intlRadar && <IntlRadarLayers view={view} loopTimes={loopTimes} index={index} opacity={radar.opacity} crossfadeMs={loop.crossfadeMs} safe={safe} />}
      <BesideRadarLayers loop={painted} opacity={radar.opacity} />
      <RadarLayer
        frames={painted.drawn.frames}
        index={painted.drawn.index}
        opacity={radar.opacity}
        crisp={(FAMILIES[product.family].crisp && product.isSite) || !radar.smooth}
        crossfadeMs={loop.crossfadeMs}
        onStatus={onPictures}
      />
      {/* Not in Broadcast mode yet, and there's no archive of it. */}
      {radar.ownMap && !OWN_MAP_HIDDEN && !product.isSite && !archived && !broadcasting && <OwnRadarMap frames={frames} index={index} opacity={radar.opacity} smooth={radar.smooth} move={radar.ownMapMove} onReady={onScans} />}
    </>
  );
}

const AirMarks = dynamic(() => import("../broadcast/air-marks").then((m) => m.AirMarks), { ssr: false });
/** What the on-air marks draw themselves. */
const ON_AIR: ReadonlySet<string> = new Set(BROADCAST_EVENTS);

/** Your own drawing, which changes with every stroke. */
function OwnDrawing() {
  const shapes = useDrawStore((s) => s.shapes);
  return <DrawingLayer shapes={shapes} />;
}

const NO_MARKS: readonly StormMark[] = [];
const NO_ROTATIONS: readonly TvsDetection[] = [];
const NO_REPORTS: StormReport[] = [];
/** What a red warning puts away until "Show all" (RadarMapProps.calm). */
const PUT_AWAY = { showFlood: false, satellite: "off", modelField: "off", showOutlook: false, showTropical: false, showWaves: false, showLightning: false, showSites: false, showCells: false, showCams: false, showBuoys: false, showAviation: false, showChasers: false } as const satisfies Partial<RadarSettings>;

export interface RadarMapProps {
  data: RadarData;
  /** What leads on the radar page; null on air. */
  opening: OpeningModel | null;
  selection: Selection | null;
  onSelect: (kind: SelectionKind, id: string) => void;
  onReady: (map: MlMap) => void;
  padding: Partial<Insets>;
  measuring: boolean;
  onStopMeasuring: () => void;
  /** On air: broadcast mode's marks in place of the map's own warnings, tracks, names and buttons. */
  broadcasting?: boolean;
  /** Under a red warning: only the place, the warnings, the radar, the storms heading here and what nobody may miss (lib/radar/calm). */
  calm?: CalmMap | null;
  /** The zoom the place is shown at; left out, the radar page's own. */
  zoom?: number;
}

/** The zoom a place opens at: closer on one radar than on the whole country's. */
export const openingZoom = (d: RadarData) => (d.product.isSite ? 7.5 : 6);

/** The radar's map with every layer, bottom to top. */
export const RadarMap = memo(function RadarMap({ data: d, opening, selection, onSelect, onReady, padding, measuring, onStopMeasuring, broadcasting = false, calm = null, zoom }: RadarMapProps) {
  const fmt = useFormat();
  const { loc, layers: chosen, radar, now, archived, product, warningZone, model } = d;
  const layers = useMemo(() => (calm ? { ...chosen, ...PUT_AWAY, placeSigns: calmSigns(chosen.placeSigns) } : chosen), [calm, chosen]);
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  // The arrows are projected tracks too: "Projected storm tracks" in Layers hides both.
  const drawings = useBroadcastStore((s) => !broadcasting || s.parts.drawing);
  const marks = broadcasting || !radar.showTracks ? NO_MARKS : (opening?.marks ?? NO_MARKS);
  const arrows = useMemo(() => new Set(marks.flatMap((m) => m.cell ?? [])), [marks]);
  // The storms' words keep off the reports' signs, the spotters' as well as the official ones, and the other storms' dots.
  const reports = useMemo(() => (!radar.showStormReports ? NO_REPORTS : calm ? calmReports(d.lsrList, calm) : d.lsrList), [radar.showStormReports, calm, d.lsrList]);
  const posts = useMemo(() => (!COMMUNITY_ENABLED || !layers.showReports ? null : calm ? calmPosts(d.posts, calm) : d.posts), [layers.showReports, calm, d.posts]);
  const cells = layers.showCells ? d.cellList : null;
  // On air they're part of the picture's own marks (AirMarks), in the picture's own size.
  const rotations = useMemo(() => {
    if (!layers.showTvs || broadcasting) return NO_ROTATIONS;
    const found = tvsCells(d.cellList);
    return calm ? calmRotations(found, calm, arrows) : found;
  }, [layers.showTvs, broadcasting, d.cellList, calm, arrows]);
  const signs = useMemo(
    () => [...reports, ...(posts ?? []), ...(cells?.filter((c) => cellSeverity(c) > 0 && !arrows.has(c.id)) ?? [])],
    [reports, posts, cells, arrows],
  );
  return (
    <MapView center={loc} zoom={zoom ?? openingZoom(d)} allow3d controls={false} restyle={broadcasting ? airMapStyle : undefined} onViewChange={d.setBbox} onReady={onReady}>
      {radar.satelliteMap && <SatelliteMapLayer />}
      <StreetLinesLayer onAir={broadcasting} />
      {/* Neither is for a small video, where their words would be missing. */}
      {!broadcasting && layers.showFlood && <FloodLayer />}
      {!broadcasting && SHOWN_KINDS.length > 0 && layers.placeSigns.length > 0 && <Signs kinds={layers.placeSigns} selectedId={picked("place")} onSelect={(id) => onSelect("place", id)} />}
      {!calm && <LoopSatellite data={d} />}
      {/* Live forecasts and analyses only: nothing to show for an archived moment. */}
      {!archived && !calm && radar.snow !== "off" && <SnowLayer map={radar.snow} threshold={radar.snowThreshold} />}
      {layers.modelField !== "off" && model.grid && <ModelFieldLayer field={layers.modelField} grid={model.grid} hour={model.index} particles={radar.modelParticles} />}
      {layers.showOutlook && <OutlookLayer features={d.outlook.data?.features ?? []} kind={d.outlook.data?.kind ?? radar.outlookKind} />}
      {!calm && d.autoOutlook.areas.length > 0 && (
        // An experiment never takes the map or a warning with it.
        <PanelBoundary name="auto-outlook-layer" resetKey={d.autoOutlook.outlook?.run}>
          <AutoOutlookLayer areas={d.autoOutlook.areas} selectedId={picked("auto-outlook")} onSelect={(id) => onSelect("auto-outlook", id)} />
        </PanelBoundary>
      )}
      {layers.showTropical && <TropicalLayer storms={d.storms} timeZone={d.timeZone} now={d.now} selectedId={picked("storm")} onSelect={(id) => onSelect("storm", id)} />}
      {layers.showWaves && <WavesLayer grid={d.waves.data ?? null} hour={d.waveHour} />}
      {layers.showLightning && <LightningLayer />}
      {!calm && <GisLayers />}
      <LoopRadar data={d} broadcasting={broadcasting} />
      {d.alerts.drawn && (
        <WarningsLayer
          alerts={d.alerts.map}
          elsewhere={broadcasting ? ON_AIR : undefined}
          selectedId={broadcasting ? null : picked("alert")}
          onSelect={(id) => {
            if (d.alerts.all.some((a) => a.id === id)) onSelect("alert", id);
          }}
        />
      )}
      {broadcasting && <AirMarks others={radar.showWarnings} rotations={layers.showTvs} />}
      {!broadcasting && !calm && radar.showWarnings && radar.showTracks && (
        <StormPathLayer alerts={d.alerts.national.data?.alerts ?? []} selectedId={picked("alert")} now={now} timeZone={warningZone} except={marks.length ? opening?.lead?.id : undefined} />
      )}
      {layers.showSites && <SitesLayer selected={product.site?.icao ?? null} onSelect={(icao) => d.setRadar({ source: "site", site: icao })} />}
      {layers.showCells && <StormCellsLayer arrows={arrows} triangles={layers.showTvs} cells={d.cellList} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      {radar.showStormReports && <StormReportsLayer reports={reports} now={now} hours={LSR_HOURS} selectedId={picked("lsr")} onSelect={(id) => onSelect("lsr", id)} storms={marks} rotations={rotations} />}
      {posts && (
        <ReportsLayer posts={posts} now={now} official={reports} selectedId={picked("post")} onSelect={(id) => onSelect("post", id)} storms={marks} rotations={rotations} />
      )}
      {layers.showCams && <WebcamsLayer cams={d.camList} selectedId={picked("cam")} onSelect={(id) => onSelect("cam", id)} />}
      {layers.showBuoys && <BuoysLayer buoys={d.buoyList} selectedId={picked("buoy")} onSelect={(id) => onSelect("buoy", id)} />}
      {layers.showAviation && (
        <AviationLayer
          airports={d.airportList}
          advisories={d.advisoryList}
          selectedAirport={picked("airport")}
          selectedAdvisory={picked("advisory")}
          onSelectAirport={(id) => onSelect("airport", id)}
          onSelectAdvisory={(id) => onSelect("advisory", id)}
        />
      )}
      {COMMUNITY_ENABLED && layers.showChasers && (
        <ChasersLayer chasers={d.chaserList} isLive={(c) => !!d.liveOf(c)} fetchedAt={trueTime(d.chasers.dataUpdatedAt)} now={now} onSelect={(u) => onSelect("chaser", u)} />
      )}
      {!calm && radar.showRings && <RangeRingsLayer center={product.site ?? loc} step={radar.ringStep} unit={fmt.units.distance} spokes={radar.ringSpokes} />}
      {layers.showTvs && !broadcasting && <TvsLayer detections={rotations} marks={marks} place={loc} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      {measuring && <MeasureTool cells={d.cellList} onClose={onStopMeasuring} />}
      {opening && marks.length > 0 && <StormMarksLayer marks={marks} place={loc} now={opening.marksAt} area={opening.lead?.geometry} padding={padding} avoid={signs} detections={rotations} labels={!calm} />}
      {!broadcasting && <UserMarker lat={loc.lat} lon={loc.lon} storms={marks} />}
      {drawings && <OwnDrawing />}
    </MapView>
  );
});
