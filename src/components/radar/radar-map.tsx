"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { qk } from "@/hooks/queries";
import { useFirstAnswerComing } from "@/hooks/use-first-answer";
import { useFormat } from "@/hooks/use-format";
import { usePart } from "@/hooks/use-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { useSafeLoop } from "@/hooks/use-safe-loop";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import type { WeatherAlert } from "@/lib/api/types";
import { BROADCAST_EVENTS } from "@/lib/broadcast/warnings";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { cellSeverity } from "@/lib/feeds/cell-path";
import type { Insets } from "@/lib/map-labels";
import { placeLabel, type StormMark } from "@/lib/map-marks";
import type { DressedStyle } from "@/lib/map/dress";
import type { FlatCameraState } from "@/lib/map/flat-camera";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { SHOWN_KINDS } from "@/lib/places/kinds";
import { tvsCells, type TvsDetection } from "@/lib/tvs-marks";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { FAMILIES } from "@/lib/radar/products";
import { calmPosts, calmReports, calmRotations, calmSigns, type CalmMap } from "@/lib/radar/calm";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { satelliteTimes } from "@/lib/radar/satellite";
import type { RadarSettings } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { clearOwnMap, setOwnMap } from "@/store/own-map-store";
import { DrawingLayer } from "../draw/drawing-layer";
import { AviationLayer } from "../map/layers/aviation-layer";
import { BuoysLayer } from "../map/layers/buoys-layer";
import { ChasersLayer } from "../map/layers/chasers-layer";
import { FloodLayer } from "../map/layers/flood-layer";
import { AddedLayers } from "../map/layers/added-layers";
import { IntlRadarLayers } from "../map/layers/intl-radar-layer";
import { LightningLayer } from "../map/layers/lightning-layer";
import { LayerPart, OnceThere } from "../map/layers/layer-part";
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
import { StormReportsLayer } from "../map/layers/storm-reports-layer";
import { StreetLinesLayer } from "../map/layers/street-lines-layer";
import { TropicalLayer } from "../map/layers/tropical-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { useMarkColors } from "../map/layers/use-mark-colors";
import { UserMarker } from "../map/layers/user-marker";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { warningFeatures } from "../map/layers/warnings-style";
import { WavesLayer } from "../map/layers/waves-layer";
import { WebcamsLayer } from "../map/layers/webcams-layer";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { MapView } from "../map/map-view";
import { useLoop } from "./loop-context";
import { useJoinedStatus } from "./own-map";
import { floodKey } from "./flood-code";
import { arrowsOf, isCrisp, marksOf, openingZoom, useRotations, useStandsIn, useTown, type MadeMap } from "./map-basics";
import { Measuring } from "./on-demand";
import type { Selection, SelectionKind } from "./radar-selection";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { noRadarSees } from "@/lib/radar/unseen";
import { PATH_EVENTS } from "@/lib/storm-path-rules";
import { StandIn, type StandInProps } from "./stand-in";
import type { RadarData } from "./use-radar-data";

const modelField = () => import("./model-field-parts").then((m) => m.ModelFieldLayer);

/* ---------- the layers that follow the loop: only these are drawn again with each frame ---------- */

function LoopSatellite({ data }: { data: RadarData }) {
  const { loop, setSatImage } = useLoop();
  const band = data.layers.satellite;
  // There's no imagery of the future: it holds the newest scan's image while forecast frames play.
  const sat = satelliteTimes(loop.drawn.frames, loop.drawn.index, data.now);
  return band === "off" ? null : <SatelliteLayer band={band} times={loop.newestOnly ? [sat.current] : sat.times} current={sat.current} onImage={setSatImage} />;
}

/** The way of warned storms: only where one is moving somewhere, which on most days is nowhere. */
const stormPathLayer = () => import("../map/layers/storm-path-layer").then((m) => m.StormPathLayer);
const hasPath = (alerts: readonly WeatherAlert[]) => alerts.some((a) => a.motion && PATH_EVENTS.has(a.event));

const nextHourMap = () => import("./next-hour-map").then((m) => m.NextHourMap);

/** The chance for the next hour (Experiment): what it says and its edges on the map. All of its code comes with the switch. */
function NextHour(props: Omit<React.ComponentProps<Awaited<ReturnType<typeof nextHourMap>>>, "loop">) {
  const { Part } = usePart(nextHourMap);
  const { loop } = useLoop();
  return Part ? <Part {...props} loop={loop} /> : null;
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
      {layers.intlRadar && <IntlRadarLayers view={view} loopTimes={loopTimes} index={index} opacity={radar.opacity} crossfadeMs={loop.crossfadeMs} safe={safe} shownOnly={loop.newestOnly} going={loop.going} onWait={loop.onWait} />}
      <BesideRadarLayers loop={painted} opacity={radar.opacity} />
      <RadarLayer
        frames={painted.drawn.frames}
        index={painted.drawn.index}
        opacity={loop.veiled ? 0 : radar.opacity}
        crisp={isCrisp(data)}
        crossfadeMs={loop.crossfadeMs}
        onStatus={onPictures}
        newestOnly={loop.newestOnly}
        going={loop.going}
      />
      {/* Not in Broadcast mode yet, and there's no archive of it. */}
      {radar.ownMap && !OWN_MAP_HIDDEN && !product.isSite && !archived && !broadcasting && <OwnRadarMap frames={frames} index={index} opacity={radar.opacity} smooth={radar.smooth} move={radar.ownMapMove} onReady={onScans} />}
    </>
  );
}

/** Maps that have had their picture: one that shows something never gets another. */
const pictured = new WeakSet<MlMap>();
/** Stands in for a map until that has drawn the same (./stand-in); the loop waits for it. */
function Opening({ map, ...props }: Omit<StandInProps, "onEnd" | "on"> & { map: MlMap }) {
  const [ended, end] = useState<MlMap | null>(() => (pictured.has(map) ? map : null));
  useEffect(() => () => void pictured.add(map), [map]);
  const onEnd = useCallback(() => end(map), [map]);
  return ended !== map && <StandIn key={mapKey(map)} on={map} map={map} {...props} onEnd={onEnd} />;
}
const keys = new WeakMap<MlMap, number>();
let made = 0;
function mapKey(map: MlMap): number {
  if (!keys.has(map)) keys.set(map, ++made);
  return keys.get(map)!;
}

/** Hands a map that's just made to the picture that was there before it (./map-stage). */
function TakeOver({ map, dressed, onMade }: { map: MlMap; dressed: DressedStyle | null; onMade: (made: MadeMap | null) => void }) {
  useLayoutEffect(() => onMade({ map, dressed }), [map, dressed, onMade]);
  useLayoutEffect(() => {
    // From now on: once that picture is done, this map must not get another.
    pictured.add(map);
    return () => onMade(null);
  }, [map, onMade]);
  return null;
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
const PUT_AWAY = { showFlood: false, satellite: "off", modelField: "off", showOutlook: false, showNextHour: false, showTropical: false, showWaves: false, showLightning: false, showSites: false, showCells: false, showCams: false, showBuoys: false, showAviation: false, showChasers: false } as const satisfies Partial<RadarSettings>;

export interface RadarMapProps {
  data: RadarData;
  /** What leads on the radar page; null on air. */
  opening: OpeningModel | null;
  selection: Selection | null;
  onSelect: (kind: SelectionKind, id: string) => void;
  onReady: (map: MlMap) => void;
  /** A map was made: MapView's `onMap`. */
  onMap?: (map: MlMap) => void;
  padding: Partial<Insets>;
  measuring: boolean;
  onStopMeasuring: () => void;
  /** On air: broadcast mode's marks in place of the map's own warnings, tracks, names and buttons. */
  broadcasting?: boolean;
  /** Under a red warning: only the place, the warnings, the radar, the storms heading here and what nobody may miss (lib/radar/calm). */
  calm?: CalmMap | null;
  /** The zoom the place is shown at; left out, the radar page's own. */
  zoom?: number;
  /** A picture was there before this map (./map-stage): where it stands, and who takes the map once it's made. Null: no more. */
  before?: { state: () => FlatCameraState; onMade: (made: MadeMap | null) => void } | null;
  /** There won't be a map, or it has gone. */
  onNoMap?: () => void;
}

/** The radar's map with every layer, bottom to top. */
export const RadarMap = memo(function RadarMap({ data: d, opening, selection, onSelect, onReady, onMap, padding, measuring, onStopMeasuring, broadcasting = false, calm = null, zoom, before = null, onNoMap }: RadarMapProps) {
  const fmt = useFormat();
  const { loc, layers: chosen, radar, now, archived, product, warningZone, model } = d;
  const layers = useMemo(() => (calm ? { ...chosen, ...PUT_AWAY, placeSigns: calmSigns(chosen.placeSigns) } : chosen), [calm, chosen]);
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  // The arrows are projected tracks too: "Projected storm tracks" in Layers hides both.
  const drawings = useBroadcastStore((s) => !broadcasting || s.parts.drawing);
  const marks = marksOf(d, opening, broadcasting);
  const arrows = useMemo(() => arrowsOf(marks), [marks]);
  // The storms' words keep off the reports' signs, the spotters' as well as the official ones, and the other storms' dots.
  const posts = useMemo(() => (!COMMUNITY_ENABLED || !layers.showReports ? null : calm ? calmPosts(d.posts, calm) : d.posts), [layers.showReports, calm, d.posts]);
  // Small marks step back from the chance for the next hour (next-hour-map says which).
  const keep = layers.showNextHour ? d.nextHour.keep : null;
  const cellList = useMemo(() => (keep ? d.cellList.filter(keep.cell) : d.cellList), [keep, d.cellList]);
  const cells = layers.showCells ? cellList : null;
  const reports = useMemo(() => {
    if (!radar.showStormReports) return NO_REPORTS;
    if (calm) return calmReports(d.lsrList, calm);
    return keep ? d.lsrList.filter(keep.report) : d.lsrList;
  }, [radar.showStormReports, calm, keep, d.lsrList]);
  const rotations = useRotations(d, calm, arrows, broadcasting);
  const signs = useMemo(
    () => [...reports, ...(posts ?? []), ...(cells?.filter((c) => cellSeverity(c) > 0 && !arrows.has(c.id)) ?? [])],
    [reports, posts, cells, arrows],
  );
  const standsIn = useStandsIn(d, broadcasting);
  const onMade = before?.onMade;
  const picture = useCallback(
    (map: MlMap, dressed: DressedStyle | null) => (onMade ? <TakeOver map={map} dressed={dressed} onMade={onMade} /> : <Opening map={map} dressed={dressed} data={d} marks={marks} rotations={rotations} />),
    [d, marks, rotations, onMade],
  );
  const town = useTown(d, broadcasting);
  const streets = useStreetKinds(broadcasting);
  const edges = useMemo(() => ({ top: 0, right: 0, bottom: 0, left: 0, ...padding }), [padding]);
  return (
    <MapView
      center={loc}
      zoom={zoom ?? openingZoom(d)}
      allow3d
      controls={false}
      restyle={broadcasting ? airMapStyle : undefined}
      town={town}
      streets={streets}
      padding={edges}
      opening={standsIn || onMade ? picture : undefined}
      start={before?.state}
      onNoMap={onNoMap}
      onViewChange={d.setBbox}
      onReady={onReady}
      onMap={onMap}
    >
      {radar.satelliteMap && <SatelliteMapLayer />}
      <StreetLinesLayer onAir={broadcasting} />
      {/* Neither is for a small video, where their words would be missing. */}
      {!broadcasting && layers.showFlood && (
        <OnceThere load={floodKey}>
          <FloodLayer />
        </OnceThere>
      )}
      {!broadcasting && SHOWN_KINDS.length > 0 && layers.placeSigns.length > 0 && <Signs kinds={layers.placeSigns} selectedId={picked("place")} onSelect={(id) => onSelect("place", id)} />}
      {!calm && <LoopSatellite data={d} />}
      {/* Live forecasts and analyses only: nothing to show for an archived moment. */}
      {!archived && !calm && radar.snow !== "off" && <SnowLayer map={radar.snow} threshold={radar.snowThreshold} />}
      {layers.modelField !== "off" && model.grid && <LayerPart load={modelField} props={{ field: layers.modelField, grid: model.grid, hour: model.index, particles: radar.modelParticles }} />}
      {layers.showOutlook && <OutlookLayer features={d.outlook.data?.features ?? []} kind={d.outlook.data?.kind ?? radar.outlookKind} />}
      {!calm && d.autoOutlook.areas.length > 0 && (
        // An experiment never takes the map or a warning with it.
        <PanelBoundary name="auto-outlook-layer" resetKey={d.autoOutlook.outlook?.run}>
          <AutoOutlookLayer areas={d.autoOutlook.areas} selectedId={picked("auto-outlook")} onSelect={(id) => onSelect("auto-outlook", id)} />
        </PanelBoundary>
      )}
      {chosen.showNextHour && !broadcasting && (
        <PanelBoundary name="next-hour-layer" resetKey={`${d.nextHour.map?.time}`}>
          <NextHour data={d} alerts={opening?.opening.alerts} avoid={cellList} />
        </PanelBoundary>
      )}
      {layers.showTropical && <TropicalLayer storms={d.storms} timeZone={d.timeZone} now={d.now} selectedId={picked("storm")} onSelect={(id) => onSelect("storm", id)} />}
      {layers.showWaves && <WavesLayer grid={d.waves.data ?? null} hour={d.waveHour} />}
      {layers.showLightning && <LightningLayer />}
      {!calm && <AddedLayers />}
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
        <LayerPart
          load={stormPathLayer}
          on={hasPath(d.alerts.national.data?.alerts ?? [])}
          props={{ alerts: d.alerts.national.data?.alerts ?? [], selectedId: picked("alert"), now, timeZone: warningZone, except: marks.length ? opening?.lead?.id : undefined }}
        />
      )}
      {layers.showSites && <SitesLayer selected={product.site?.icao ?? null} onSelect={(icao) => d.setRadar({ source: "site", site: icao })} />}
      {layers.showCells && <StormCellsLayer arrows={arrows} triangles={layers.showTvs} cells={cellList} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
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
      <Measuring open={measuring} cells={d.cellList} onClose={onStopMeasuring} />
      {opening && marks.length > 0 && <StormMarksLayer marks={marks} place={loc} now={opening.marksAt} area={opening.lead?.geometry} padding={padding} avoid={signs} detections={rotations} labels={!calm} />}
      {!broadcasting && <UserMarker lat={loc.lat} lon={loc.lon} storms={marks} />}
      {drawings && <OwnDrawing />}
    </MapView>
  );
});
