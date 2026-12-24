"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { qk } from "@/hooks/queries";
import { useFirstAnswerComing } from "@/hooks/use-first-answer";
import { useFormat } from "@/hooks/use-format";
import type { OpeningModel } from "@/hooks/use-opening";
import { useSafeLoop } from "@/hooks/use-safe-loop";
import { BROADCAST_EVENTS } from "@/lib/broadcast/warnings";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { cellSeverity } from "@/lib/feeds/storm-parse";
import type { Insets } from "@/lib/map-labels";
import { placeLabel, type StormMark } from "@/lib/map-marks";
import type { DressedStyle } from "@/lib/map/dress";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { SHOWN_KINDS } from "@/lib/places/places";
import { tvsCells, type TvsDetection } from "@/lib/tvs-marks";
import { FAMILIES } from "@/lib/radar/products";
import { satelliteTimes } from "@/lib/radar/satellite";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { DrawingLayer } from "../draw/drawing-layer";
import { LiveDrawingLayer } from "../draw/live-drawing";
import { AviationLayer } from "../map/layers/aviation-layer";
import { BuoysLayer } from "../map/layers/buoys-layer";
import { ChasersLayer } from "../map/layers/chasers-layer";
import { FloodLayer } from "../map/layers/flood-layer";
import { GisLayers } from "../map/layers/gis-layers";
import { IntlRadarLayers } from "../map/layers/intl-radar-layer";
import { LightningLayer } from "../map/layers/lightning-layer";
import { ModelFieldLayer } from "../map/layers/model-field-layer";
import { OutlookLayer } from "../map/layers/outlook-layer";
import { BesideRadarLayers } from "../map/layers/beside-radar-layer";
import { RadarLayer } from "../map/layers/radar-layer";
import { RangeRingsLayer } from "../map/layers/range-rings-layer";
import { ReportsLayer } from "../map/layers/reports-layer";
import { SatelliteLayer } from "../map/layers/satellite-layer";
import { SatelliteMapLayer } from "../map/layers/satellite-map-layer";
import { SignsLayer } from "../map/layers/signs-layer";
import { SitesLayer } from "../map/layers/sites-layer";
import { SnowLayer } from "../map/layers/snow-layer";
import { StormCellsLayer } from "../map/layers/storm-cells-layer";
import { StormMarksLayer } from "../map/layers/storm-marks-layer";
import { StormPathLayer } from "../map/layers/storm-path-layer";
import { StormReportsLayer } from "../map/layers/storm-reports-layer";
import { StreetLinesLayer, useStreetKinds } from "../map/layers/street-lines-layer";
import { TropicalLayer } from "../map/layers/tropical-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { useMarkColors } from "../map/layers/use-mark-colors";
import { UserMarker } from "../map/layers/user-marker";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { warningFeatures } from "../map/layers/warnings-style";
import { WavesLayer } from "../map/layers/waves-layer";
import { WebcamsLayer } from "../map/layers/webcams-layer";
import { MapView } from "../map/map-view";
import { OpeningPicture } from "../map/opening-picture";
import { MeasureTool } from "../map/measure-tool";
import { useLoop } from "./loop-context";
import type { Selection, SelectionKind } from "./radar-selection";
import type { RadarData } from "./use-radar-data";

/* ---------- the layers that follow the loop: only these are drawn again with each frame ---------- */

function LoopSatellite({ data }: { data: RadarData }) {
  const { loop, setSatImage } = useLoop();
  const band = data.layers.satellite;
  // There's no imagery of the future: it holds the newest scan's image while forecast frames play.
  const sat = satelliteTimes(loop.drawn.frames, loop.drawn.index, data.now);
  return band === "off" ? null : <SatelliteLayer band={band} times={sat.times} current={sat.current} onImage={setSatImage} />;
}

function LoopRadar({ data, broadcasting }: { data: RadarData; broadcasting: boolean }) {
  const { loop } = useLoop();
  const { radar, product, layers, bbox } = data;
  const { frames, index } = loop.drawn;
  // Viewers get the usual colours, whatever the presenter reads best.
  const painted = useSafeLoop(loop, product.family, broadcasting);
  // Other countries' radar is matched to the loop's observed scans (forecast frames get none).
  const loopTimes = useMemo(() => frames.map((f) => (f.forecast ? Number.NaN : f.time)), [frames]);
  const view = useMemo<[number, number, number, number] | null>(() => (bbox ? [bbox.west, bbox.south, bbox.east, bbox.north] : null), [bbox]);
  return (
    <>
      {layers.intlRadar && <IntlRadarLayers view={view} loopTimes={loopTimes} index={index} opacity={radar.opacity} crossfadeMs={loop.crossfadeMs} />}
      <BesideRadarLayers loop={painted} opacity={radar.opacity} />
      <RadarLayer
        frames={painted.drawn.frames}
        index={painted.drawn.index}
        opacity={loop.veiled ? 0 : radar.opacity}
        crisp={isCrisp(data)}
        crossfadeMs={loop.crossfadeMs}
        onStatus={loop.onStatus}
      />
    </>
  );
}

/** The scan's tiles as they are, for one radar's velocity and such, or when the smoothing is off. */
const isCrisp = ({ product, radar }: RadarData) => (FAMILIES[product.family].crisp && product.isSite) || !radar.smooth;

/** Maps that have had their picture: one that shows something never gets another. */
const pictured = new WeakSet<MlMap>();
interface OpeningProps {
  map: MlMap;
  dressed: DressedStyle | null;
  data: RadarData;
  marks: readonly StormMark[];
  rotations: readonly TvsDetection[];
}
/** Stands in for a map until that has drawn the same (map/opening-picture); the loop waits for it. */
function Opening(props: OpeningProps) {
  const [ended, end] = useState<MlMap | null>(() => (pictured.has(props.map) ? props.map : null));
  return ended !== props.map && <Picture {...props} onEnd={end} />;
}
function Picture({ map, dressed, data, marks, rotations, onEnd }: OpeningProps & { onEnd: (map: MlMap) => void }) {
  const { loop } = useLoop();
  const { hold, veil } = loop;
  const { radar, alerts, loc } = data;
  const picture = useRef<OpeningPicture | null>(null);
  useEffect(() => {
    hold(true);
    veil(true);
    const p = new OpeningPicture(map, { reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onScan: () => veil(false), onGone: () => hold(false), onEnd: () => onEnd(map) });
    picture.current = p;
    return () => {
      picture.current = null;
      pictured.add(map);
      p.remove();
      hold(false);
      veil(false);
    };
  }, [map, hold, veil, onEnd]);
  const stormsComing = useFirstAnswerComing(qk.stormCells);
  useEffect(() => picture.current?.setStorms(stormsComing), [map, stormsComing]);
  useEffect(() => {
    if (dressed) picture.current?.setStyle(dressed);
  }, [map, dressed]);
  const scan = loop.drawn.frames[loop.drawn.index] ?? null;
  const crisp = isCrisp(data);
  const painted = useSafeLoop(loop, data.product.family).drawn;
  const shown = painted.frames[painted.index]?.id;
  const on = useMemo(() => (shown == null ? null : { id: shown, safe: shown !== scan?.id }), [shown, scan]);
  useEffect(() => picture.current?.setScan(scan, { opacity: radar.opacity, crisp, on }), [map, scan, radar.opacity, crisp, on]);
  // Known once either answer is here: the storm warnings, or the rest of the country's.
  const known = !!alerts.national.data || alerts.map.length > 0;
  const warnings = useMemo(() => (!alerts.drawn ? "none" : known ? warningFeatures(alerts.map) : null), [alerts.drawn, alerts.map, known]);
  useEffect(() => picture.current?.setWarnings(warnings), [map, warnings]);
  const colors = useMarkColors();
  useEffect(() => picture.current?.setRotations({ detections: rotations, marks, place: loc, colors }), [map, rotations, marks, loc, colors]);
  return null;
}

const AirMarks = dynamic(() => import("../broadcast/air-marks").then((m) => m.AirMarks), { ssr: false });
/** What the on-air marks draw themselves. */
const ON_AIR: ReadonlySet<string> = new Set(BROADCAST_EVENTS);

/** Your own drawing, which changes with every stroke. */
function OwnDrawing() {
  const shapes = useDrawStore((s) => s.shapes);
  return <DrawingLayer id="mine" shapes={shapes} />;
}

const NO_MARKS: readonly StormMark[] = [];
const NO_ROTATIONS: readonly TvsDetection[] = [];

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
  /** The zoom the place is shown at; left out, the radar page's own. */
  zoom?: number;
}

/** The zoom a place opens at: closer on one radar than on the whole country's. */
export const openingZoom = (d: RadarData) => (d.product.isSite ? 7.5 : 6);

/** The radar's map with every layer, bottom to top. */
export const RadarMap = memo(function RadarMap({ data: d, opening, selection, onSelect, onReady, padding, measuring, onStopMeasuring, broadcasting = false, zoom }: RadarMapProps) {
  const fmt = useFormat();
  const { loc, layers, radar, now, archived, product, warningZone, model } = d;
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  // The arrows are projected tracks too: "Projected storm tracks" in Layers hides both.
  const drawings = useBroadcastStore((s) => !broadcasting || s.parts.drawing);
  const marks = broadcasting || !radar.showTracks ? NO_MARKS : (opening?.marks ?? NO_MARKS);
  const arrows = useMemo(() => new Set(marks.flatMap((m) => m.cell ?? [])), [marks]);
  // The storms' words keep off the reports' signs, the spotters' as well as the official ones, and the other storms' dots.
  const posts = COMMUNITY_ENABLED && layers.showReports ? d.posts : null;
  const cells = layers.showCells ? d.cellList : null;
  // On air they're part of the picture's own marks (AirMarks), in the picture's own size.
  const rotations = useMemo(() => (layers.showTvs && !broadcasting ? tvsCells(d.cellList) : NO_ROTATIONS), [layers.showTvs, broadcasting, d.cellList]);
  const signs = useMemo(
    () => [...(radar.showStormReports ? d.lsrList : []), ...(posts ?? []), ...(cells?.filter((c) => cellSeverity(c) > 0 && !arrows.has(c.id)) ?? [])],
    [radar.showStormReports, d.lsrList, posts, cells, arrows],
  );
  // What others are watching changes by itself as little as possible, the archive has its times to wait for, and the
  // satellite map has no land to draw: they open as they are. A map in 3D is tilted, and the picture is flat.
  const flat = !useMapStyleStore((s) => s.style.terrain3d);
  const standsIn = flat && !broadcasting && !archived && !radar.satelliteMap;
  const picture = useCallback((map: MlMap, dressed: DressedStyle | null) => <Opening map={map} dressed={dressed} data={d} marks={marks} rotations={rotations} />, [d, marks, rotations]);
  const town = useMemo(() => (broadcasting || !placeLabel(loc.name) ? null : { name: loc.name, lat: loc.lat, lon: loc.lon }), [broadcasting, loc.name, loc.lat, loc.lon]);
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
      opening={standsIn ? picture : undefined}
      onViewChange={d.setBbox}
      onReady={onReady}
    >
      {radar.satelliteMap && <SatelliteMapLayer />}
      <StreetLinesLayer onAir={broadcasting} />
      {/* Neither is for a small video, where their words would be missing. */}
      {!broadcasting && layers.showFlood && <FloodLayer />}
      {!broadcasting && SHOWN_KINDS.length > 0 && layers.signs.length > 0 && <SignsLayer kinds={layers.signs} selectedId={picked("place")} onSelect={(id) => onSelect("place", id)} />}
      <LoopSatellite data={d} />
      {/* Live forecasts and analyses only: nothing to show for an archived moment. */}
      {!archived && radar.snow !== "off" && <SnowLayer map={radar.snow} threshold={radar.snowThreshold} />}
      {layers.modelField !== "off" && model.grid && <ModelFieldLayer field={layers.modelField} grid={model.grid} hour={model.index} particles={radar.modelParticles} />}
      {layers.showOutlook && <OutlookLayer features={d.outlook.data?.features ?? []} kind={d.outlook.data?.kind ?? radar.outlookKind} />}
      {layers.showTropical && <TropicalLayer storms={d.storms} selectedId={picked("storm")} onSelect={(id) => onSelect("storm", id)} />}
      {layers.showWaves && <WavesLayer grid={d.waves.data ?? null} hour={d.waveHour} />}
      {layers.showLightning && <LightningLayer />}
      <GisLayers />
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
      {!broadcasting && radar.showWarnings && radar.showTracks && (
        <StormPathLayer alerts={d.alerts.national.data?.alerts ?? []} selectedId={picked("alert")} now={now} timeZone={warningZone} except={marks.length ? opening?.lead?.id : undefined} />
      )}
      {layers.showSites && <SitesLayer selected={product.site?.icao ?? null} onSelect={(icao) => d.setRadar({ source: "site", site: icao })} />}
      {layers.showCells && <StormCellsLayer arrows={arrows} triangles={layers.showTvs} cells={d.cellList} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      {radar.showStormReports && <StormReportsLayer reports={d.lsrList} now={now} hours={LSR_HOURS} selectedId={picked("lsr")} onSelect={(id) => onSelect("lsr", id)} storms={marks} rotations={rotations} />}
      {COMMUNITY_ENABLED && layers.showReports && (
        <ReportsLayer posts={d.posts} now={now} official={radar.showStormReports ? d.lsrList : undefined} selectedId={picked("post")} onSelect={(id) => onSelect("post", id)} storms={marks} rotations={rotations} />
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
        <ChasersLayer chasers={d.chaserList} isLive={(c) => !!d.liveOf(c)} fetchedAt={d.chasers.dataUpdatedAt} now={now} onSelect={(u) => onSelect("chaser", u)} />
      )}
      {radar.showRings && <RangeRingsLayer center={product.site ?? loc} step={radar.ringStep} unit={fmt.units.distance} spokes={radar.ringSpokes} />}
      {layers.showTvs && !broadcasting && <TvsLayer detections={rotations} marks={marks} place={loc} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      {measuring && <MeasureTool cells={d.cellList} onClose={onStopMeasuring} />}
      {opening && marks.length > 0 && <StormMarksLayer marks={marks} place={loc} now={opening.marksAt} area={opening.lead?.geometry} padding={padding} avoid={signs} detections={rotations} />}
      {!broadcasting && <UserMarker lat={loc.lat} lon={loc.lon} storms={marks} />}
      {drawings && <OwnDrawing />}
      {drawings && <LiveDrawingLayer />}
    </MapView>
  );
});
