"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { qk } from "@/hooks/queries";
import { useFirstAnswerComing } from "@/hooks/use-first-answer";
import { useFormat } from "@/hooks/use-format";
import { usePart } from "@/hooks/use-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { useSafeLoop } from "@/hooks/use-safe-loop";
import type { WeatherAlert } from "@/lib/api/types";
import { BROADCAST_EVENTS } from "@/lib/broadcast/warnings";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { cellSeverity } from "@/lib/feeds/cell-path";
import type { Insets } from "@/lib/map-labels";
import { placeLabel, type StormMark } from "@/lib/map-marks";
import type { DressedStyle } from "@/lib/map/dress";
import { stands } from "@/lib/map/stands";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { SHOWN_KINDS } from "@/lib/places/kinds";
import { tvsCells, type TvsDetection } from "@/lib/tvs-marks";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { FAMILIES } from "@/lib/radar/products";
import { calmPosts, calmReports, calmRotations, calmSigns, type CalmMap } from "@/lib/radar/calm";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { satelliteTimes } from "@/lib/radar/satellite";
import { untilThere } from "@/lib/until-there";
import type { RadarSettings } from "@/store/app-store";
import { useStormPathStore } from "@/store/storm-path-store";
import { useDrawStore } from "@/store/draw-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { clearOwnMap, setOwnMap } from "@/store/own-map-store";
import { inVisit, useVisit3d } from "@/store/visit-3d-store";
import { FloodLayer } from "../map/layers/flood-layer";
import { AddedLayers } from "../map/layers/added-layers";
import { LightningLayer } from "../map/layers/lightning-layer";
import { useFarRadars } from "@/hooks/use-far-radars";
import { intlRadarsInView } from "@/lib/radar/intl";
import { LayerPart, OnceThere } from "../map/layers/layer-part";
import { later } from "../ui/later";
import { PanelBoundary } from "../ui/panel-boundary";
import { BesideRadarLayers } from "../map/layers/beside-radar-layer";
import { RadarLayer } from "../map/layers/radar-layer";
import { ReportsLayer } from "../map/layers/reports-layer";
import { Signs } from "../map/layers/signs";
import { SitesLayer } from "../map/layers/sites-layer";
import { StormCellsLayer } from "../map/layers/storm-cells-layer";
import { StormMarksLayer } from "../map/layers/storm-marks-layer";
import { StormReportsLayer } from "../map/layers/storm-reports-layer";
import { StreetLinesLayer, useStreetKinds } from "../map/layers/street-lines-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { useMarkColors } from "../map/layers/use-mark-colors";
import { UserMarker } from "../map/layers/user-marker";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { warningFeatures } from "../map/layers/warnings-style";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { MapView } from "../map/map-view";
import { OpeningPicture } from "../map/opening-picture";
import { useLater, useLoop } from "./loop-context";
import { useJoinedStatus } from "./own-map";
import { floodKey } from "./flood-code";
import { Measuring } from "./on-demand";
import type { Selection, SelectionKind } from "./radar-selection";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { noRadarSees } from "@/lib/radar/unseen";
import { readForDams, surgeShown, wetsRoads } from "@/lib/surge/when";
import { PATH_EVENTS } from "@/lib/storm-path-rules";
import type { RadarData } from "./use-radar-data";
import { useStorm3d } from "@/store/storm-3d-store";

const abroad = () => import("../map/layers/intl-radar-part").then((m) => m.IntlRadarLayers);
const storm3d = () => import("./storm-3d").then((m) => m.Storm3dOnMap);
/** A storm in 3D, once somebody asked for it: nobody else loads its code. */
function Storm3d(props: { data: RadarData; opening: OpeningModel | null }) {
  const cell = useStorm3d((s) => s.cell);
  return cell && <LayerPart load={storm3d} props={{ cell, ...props }} />;
}
const modelField = () => import("./model-field-parts").then((m) => m.ModelFieldLayer);

/* ---------- the layers that follow the loop: only these are drawn again with each frame ---------- */

function LoopSatellite({ data }: { data: RadarData }) {
  const { loop, setSatImage } = useLoop();
  const band = data.layers.satellite;
  // There's no imagery of the future: it holds the newest scan's image while forecast frames play.
  const sat = satelliteTimes(loop.drawn.frames, loop.drawn.index, data.now);
  return band === "off" ? null : <LayerPart load={satelliteLayer} props={{ band, times: loop.newestOnly ? [sat.current] : sat.times, current: sat.current, onImage: setSatImage }} />;
}

/** Tropical storms: on most days there are none, anywhere. */
const tropicalLayer = () => import("../map/layers/tropical-layer").then((m) => m.TropicalLayer);

/** The way of warned storms: only where one is moving somewhere, which on most days is nowhere. */
const stormPathLayer = () => import("../map/layers/storm-path-layer").then((m) => m.StormPathLayer);
const hasPath = (alerts: readonly WeatherAlert[]) => alerts.some((a) => a.motion && PATH_EVENTS.has(a.event));

/*
 * Where storms are now, where they're going from here and when: all of that is said of now. Over an hour that's still to
 * come the arrow would start where the storm no longer is, and "any minute" would be wrong. So it's put away there.
 */
type PathProps = React.ComponentProps<Awaited<ReturnType<typeof stormPathLayer>>>;
function PathsNow({ on, ...props }: Omit<PathProps, "shown"> & { on: boolean }) {
  return <LayerPart load={stormPathLayer} on={on} urgent props={{ ...props, shown: !useLater() }} />;
}
const Marks = memo(StormMarksLayer);
function MarksNow(props: React.ComponentProps<typeof StormMarksLayer>) {
  return <Marks {...props} marks={useLater() ? NO_MARKS : props.marks} />;
}
const Cells = memo(StormCellsLayer);
function CellsNow(props: Omit<React.ComponentProps<typeof StormCellsLayer>, "later">) {
  return <Cells {...props} later={useLater()} />;
}
// Faint, not away: nobody may miss a rotation, and it would blink with every round of the loop.
const Rotations = memo(TvsLayer);
function RotationsNow(props: Omit<React.ComponentProps<typeof TvsLayer>, "faint">) {
  return <Rotations {...props} faint={useLater()} />;
}

type NamesProps = React.ComponentProps<Awaited<ReturnType<typeof namesLayer>>>;
/** `paths`: storms' paths are drawn, whose callouts name towns too; over an hour that's still to come they're put away. */
function NamesNow({ paths, ...props }: Omit<NamesProps, "calledOut"> & { paths: boolean }) {
  const later = useLater();
  return <LayerPart load={namesLayer} props={{ ...props, calledOut: paths && !later }} />;
}

const nextHourMap = () => import("./next-hour-map").then((m) => m.NextHourMap);

/** The chance for the next hour (Experiment): what it says and its edges on the map. All of its code comes with the switch. */
function NextHour(props: Omit<React.ComponentProps<Awaited<ReturnType<typeof nextHourMap>>>, "loop">) {
  const { Part } = usePart(nextHourMap);
  const { loop } = useLoop();
  return Part ? <Part {...props} loop={loop} /> : null;
}

const autoOutlook = () => import("./few-parts").then((m) => m.AutoOutlookLayer);
const satelliteLayer = () => import("./few-parts").then((m) => m.SatelliteLayer);
const outlookLayer = () => import("./few-parts").then((m) => m.OutlookLayer);
const snowLayer = () => import("./few-parts").then((m) => m.SnowLayer);
const wavesLayer = () => import("./few-parts").then((m) => m.WavesLayer);
const drawingLayer = () => import("./few-parts").then((m) => m.DrawingLayer);
const crossings = () => import("./few-parts").then((m) => m.CrossingsLayer);
const dams = () => import("./few-parts").then((m) => m.DamsLayer);
const floodTicks = () => import("./few-parts").then((m) => m.FloodTicks);
const aviation = () => import("./few-parts").then((m) => m.AviationLayer);
const surgeLayer = () => import("./few-parts").then((m) => m.SurgeLayer);
/** The river an open flood warning names. */
const riverLayer = () => import("../map/layers/river-layer").then((m) => m.RiverLayer);
/** What else an open warning names. */
const namesLayer = () => import("../map/layers/warned-names-layer").then((m) => m.WarnedNamesLayer);
const countyNames = () => import("./around-warning").then((m) => m.CountyNamesLayer);
const exits = () => import("./around-warning").then((m) => m.ExitsLayer);

/** None of the living map's code or pictures comes to who has it off. */
const livingLayer = () => import("../map/layers/living-layer").then((m) => m.LivingLayer);
const webcams = () => import("../map/layers/webcams-layer").then((m) => m.WebcamsLayer);
const buoys = () => import("../map/layers/buoys-layer").then((m) => m.BuoysLayer);
const chasers = () => import("../map/layers/chasers-layer").then((m) => m.ChasersLayer);
const rangeRings = () => import("../map/layers/range-rings-layer").then((m) => m.RangeRingsLayer);
const pastPaths = () => import("../map/layers/past-paths-layer").then((m) => m.PastPathsLayer);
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
  // Around a storm in 3D the flat radar is pale. The loop waits at the scan nearest to it, so no other time and no estimate lies under it.
  // (Never on air: leaving Radar closes the storm.)
  const opacity = radar.opacity * useStorm3d((s) => s.pale);
  // Viewers get the usual colours, whatever the presenter reads best.
  const painted = useSafeLoop(loop, product.family, broadcasting);
  const safe = useSafeColors() && !broadcasting;
  // Other countries' radar is matched to the loop's observed scans (forecast frames get none).
  const loopTimes = useMemo(() => frames.map((f) => (f.forecast ? Number.NaN : f.time)), [frames]);
  const view = useMemo<[number, number, number, number] | null>(() => (bbox ? [bbox.west, bbox.south, bbox.east, bbox.north] : null), [bbox]);
  // Asked again when the list of those outside the US and Canada is there.
  const known = useFarRadars(layers.intlRadar ? view : null);
  const abroadNow = known === "here" && intlRadarsInView(view).length > 0;
  return (
    <>
      <LayerPart load={abroad} on={layers.intlRadar && abroadNow} props={{ view, loopTimes, index, opacity, crossfadeMs: loop.crossfadeMs, safe, shownOnly: loop.newestOnly, going: loop.going, onWait: loop.onWait }} />
      <BesideRadarLayers loop={painted} opacity={opacity} />
      <RadarLayer
        frames={painted.drawn.frames}
        index={painted.drawn.index}
        opacity={loop.veiled ? 0 : opacity}
        crisp={isCrisp(data)}
        crossfadeMs={loop.crossfadeMs}
        onStatus={onPictures}
        newestOnly={loop.newestOnly}
        going={loop.going}
        gray={loop.old?.look === "gray"}
      />
      {/* Not in Broadcast mode yet, and there's no archive of it. */}
      {radar.ownMap && !OWN_MAP_HIDDEN && !product.isSite && !archived && !broadcasting && <OwnRadarMap frames={frames} index={index} opacity={opacity} smooth={radar.smooth} move={radar.ownMapMove} onReady={onScans} />}
    </>
  );
}

/** The scan's tiles as they are, for one radar's velocity and such, or when the smoothing is off. */
const isCrisp = ({ product, radar }: RadarData) => (FAMILIES[product.family].crisp && product.isSite) || !radar.smooth;

/** The map says that the radar is loading once it has been missing this long. */
const RADAR_WORDS_MS = 500;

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
  const [ended, end] = useState<MlMap | null>(() => (pictured.has(props.map) || props.map.getPitch() > 0 ? props.map : null));
  return ended !== props.map && <Picture {...props} onEnd={end} />;
}
function Picture({ map, dressed, data, marks, rotations, onEnd }: OpeningProps & { onEnd: (map: MlMap) => void }) {
  const t = useT();
  const { loop } = useLoop();
  const { hold, veil } = loop;
  const { radar, alerts, loc } = data;
  const picture = useRef<OpeningPicture | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    hold(true);
    veil(true);
    const p = new OpeningPicture(map, { reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onScan: () => veil(false), onWait: setMissing, onGone: () => hold(false), onEnd: () => onEnd(map) });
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
  // On the map itself: a phone's sheet covers the time bar, and a gap under a warning would read as dry weather.
  if (!missing || loop.unavailable || radar.opacity === 0 || noRadarSees(loc, data.layers.intlRadar)) return null;
  return (
    <p {...MAP_OVERLAY} className="label pointer-events-none absolute top-[var(--map-tools-top,12px)] left-[var(--map-tools-left,10px)] z-[33] animate-[air-in_0.3s_both] rounded-md bg-surface-2 px-2.5 py-1.5" style={{ animationDelay: `${RADAR_WORDS_MS}ms` }}>
      {t("Loading radar")}
    </p>
  );
}

/** Its code comes with its switch. */
const SatelliteMapLayer = later(untilThere(() => import("../map/layers/satellite-map-layer").then((m) => m.SatelliteMapLayer)));
const AirMarks = later(untilThere(() => import("../broadcast/air-marks").then((m) => m.AirMarks), true));
/** What the on-air marks draw themselves. */
const ON_AIR: ReadonlySet<string> = new Set(BROADCAST_EVENTS);

/** Your own drawing, which changes with every stroke. */
function OwnDrawing() {
  const shapes = useDrawStore((s) => s.shapes);
  const open = useDrawStore((s) => s.open);
  return <LayerPart load={drawingLayer} on={open || shapes.length > 0} props={{ shapes }} />;
}

const NO_MARKS: readonly StormMark[] = [];
const NO_ROTATIONS: readonly TvsDetection[] = [];
const NO_REPORTS: StormReport[] = [];
/** What a red warning puts away until "Show all" (RadarMapProps.calm). */
const PUT_AWAY = { showFlood: false, surge: "off", satellite: "off", modelField: "off", showOutlook: false, showNextHour: false, showTropical: false, showWaves: false, showLightning: false, showSites: false, showCells: false, showCams: false, showBuoys: false, showAviation: false, showChasers: false } as const satisfies Partial<RadarSettings>;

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
  /** Your own drawings are shown. */
  drawings?: boolean;
  /** Under a red warning: only the place, the warnings, the radar, the storms heading here and what nobody may miss (lib/radar/calm). */
  calm?: CalmMap | null;
  /** The zoom the place is shown at; left out, the radar page's own. */
  zoom?: number;
}

/** The zoom a place opens at: closer on one radar than on the whole country's. */
export const openingZoom = (d: RadarData) => (d.product.isSite ? 7.5 : 6);

/** The radar's map with every layer, bottom to top. */
export const RadarMap = memo(function RadarMap({ data: d, opening, selection, onSelect, onReady, onMap, padding, measuring, onStopMeasuring, broadcasting = false, drawings = true, calm = null, zoom }: RadarMapProps) {
  const fmt = useFormat();
  const { loc, layers: chosen, radar, now, archived, product, warningZone, model } = d;
  const layers = useMemo(() => (calm ? { ...chosen, ...PUT_AWAY, placeSigns: calmSigns(chosen.placeSigns) } : chosen), [calm, chosen]);
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  const surge = archived ? "off" : surgeShown(layers.surge, d.alerts.all);
  const wet = useMemo(() => (broadcasting || archived ? [] : d.alerts.all.filter(wetsRoads)), [broadcasting, archived, d.alerts.all]);
  const dammed = useMemo(() => (broadcasting || archived ? [] : d.alerts.all.filter(readForDams)), [broadcasting, archived, d.alerts.all]);
  const open = d.alerts.all.find((a) => a.id === picked("alert"));
  const flood = open?.event === "Flood Warning" ? open : null;
  // The arrows are projected tracks too: "Projected storm tracks" in Layers hides both.
  const past = useStormPathStore((s) => s.past);
  const marks = broadcasting || !radar.showTracks ? NO_MARKS : (opening?.marks ?? NO_MARKS);
  const arrows = useMemo(() => new Set(marks.flatMap((m) => m.cell ?? [])), [marks]);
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
  // What others are watching changes by itself as little as possible, the archive has its times to wait for, and the
  // satellite map has no land to draw: they open as they are. A map that opens tilted has none either: the picture is flat.
  // The 3D button's, never the picture's on air.
  const visit3d = useVisit3d((s) => s.on);
  useEffect(() => () => useVisit3d.setState({ on: false }), []);
  const flat = !useMapStyleStore((s) => stands(s.style, zoom ?? openingZoom(d)));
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
      restyle={broadcasting ? airMapStyle : visit3d ? inVisit : undefined}
      town={town}
      streets={streets}
      padding={edges}
      opening={standsIn ? picture : undefined}
      onViewChange={d.setBbox}
      onReady={onReady}
      onMap={onMap}
    >
      {radar.satelliteMap && <SatelliteMapLayer />}
      {/* The ground as it is now: on air its key would be missing. */}
      <LayerPart load={livingLayer} on={d.living && !broadcasting} props={{ d }} />
      <StreetLinesLayer onAir={broadcasting} />
      {/* Neither is for a small video, where their words would be missing. */}
      <LayerPart load={surgeLayer} on={!broadcasting && surge !== "off"} urgent props={{ kind: surge }} />
      <LayerPart load={crossings} on={wet.length > 0} props={{ wet }} />
      <LayerPart load={dams} on={dammed.length > 0} props={{ alerts: dammed }} />
      {!broadcasting && layers.showFlood && (
        <OnceThere load={floodKey}>
          <FloodLayer />
        </OnceThere>
      )}
      {!broadcasting && SHOWN_KINDS.length > 0 && layers.placeSigns.length > 0 && <Signs kinds={layers.placeSigns} selectedId={picked("place")} onSelect={(id) => onSelect("place", id)} />}
      {!calm && <LoopSatellite data={d} />}
      {/* Live forecasts and analyses only: nothing to show for an archived moment. */}
      <LayerPart load={snowLayer} on={!archived && !calm && radar.snow !== "off"} props={{ map: radar.snow as Exclude<typeof radar.snow, "off">, threshold: radar.snowThreshold }} />
      {layers.modelField !== "off" && model.grid && <LayerPart load={modelField} props={{ field: layers.modelField, grid: model.grid, hour: model.index, particles: radar.modelParticles }} />}
      <LayerPart load={outlookLayer} on={layers.showOutlook} props={{ features: d.outlook.data?.features ?? [], kind: d.outlook.data?.kind ?? radar.outlookKind }} />
      {!calm && d.autoOutlook.areas.length > 0 && (
        // An experiment never takes the map or a warning with it.
        <PanelBoundary name="auto-outlook-layer" resetKey={d.autoOutlook.outlook?.run}>
          <LayerPart load={autoOutlook} props={{ areas: d.autoOutlook.areas, selectedId: picked("auto-outlook"), onSelect: (id: string) => onSelect("auto-outlook", id) }} />
        </PanelBoundary>
      )}
      {chosen.showNextHour && !broadcasting && (
        <PanelBoundary name="next-hour-layer" resetKey={`${d.nextHour.map?.time}`}>
          <NextHour data={d} alerts={opening?.opening.alerts} avoid={cellList} />
        </PanelBoundary>
      )}
      {layers.showTropical && <LayerPart load={tropicalLayer} on={d.storms.length > 0} props={{ storms: d.storms, timeZone: d.timeZone, now: d.now, selectedId: picked("storm"), onSelect: (id: string) => onSelect("storm", id) }} />}
      <LayerPart load={wavesLayer} on={layers.showWaves} props={{ grid: d.waves.data ?? null, hour: d.waveHour }} />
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
      <LayerPart load={floodTicks} on={d.alerts.drawn && !broadcasting && radar.safeColors} props={{ alerts: d.alerts.map }} />
      {broadcasting && <AirMarks others={radar.showWarnings} rotations={layers.showTvs} />}
      {!broadcasting && !calm && radar.showWarnings && radar.showTracks && (
        <PathsNow on={hasPath(d.alerts.national.data?.alerts ?? [])} alerts={d.alerts.national.data?.alerts ?? []} selectedId={picked("alert")} now={now} timeZone={warningZone} except={marks.length ? opening?.lead?.id : undefined} />
      )}
      {!broadcasting && flood && <LayerPart load={riverLayer} props={{ alert: flood }} />}
      {layers.showSites && <SitesLayer selected={product.site?.icao ?? null} onSelect={(icao) => d.setRadar({ source: "site", site: icao })} />}
      {layers.showCells && <CellsNow arrows={arrows} triangles={layers.showTvs} cells={cellList} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      {radar.showStormReports && <StormReportsLayer reports={reports} now={now} hours={LSR_HOURS} selectedId={picked("lsr")} onSelect={(id) => onSelect("lsr", id)} storms={marks} rotations={rotations} />}
      {posts && (
        <ReportsLayer posts={posts} now={now} official={reports} selectedId={picked("post")} onSelect={(id) => onSelect("post", id)} storms={marks} rotations={rotations} />
      )}
      <LayerPart load={webcams} on={layers.showCams} props={{ cams: d.camList, selectedId: picked("cam"), onSelect: (id: string) => onSelect("cam", id) }} />
      <LayerPart load={buoys} on={layers.showBuoys} props={{ buoys: d.buoyList, selectedId: picked("buoy"), onSelect: (id: string) => onSelect("buoy", id) }} />
      <LayerPart
        load={aviation}
        on={layers.showAviation}
        props={{ airports: d.airportList, advisories: d.advisoryList, selectedAirport: picked("airport"), selectedAdvisory: picked("advisory"), onSelectAirport: (id: string) => onSelect("airport", id), onSelectAdvisory: (id: string) => onSelect("advisory", id) }}
      />
      <LayerPart load={chasers} on={COMMUNITY_ENABLED && layers.showChasers} props={{ chasers: d.chaserList, isLive: (c: (typeof d.chaserList)[number]) => !!d.liveOf(c), fetchedAt: trueTime(d.chasers.dataUpdatedAt), now, onSelect: (u: string) => onSelect("chaser", u) }} />
      <LayerPart load={pastPaths} on={!calm && !broadcasting && past} props={{ known: d.alerts }} />
      <LayerPart load={rangeRings} on={!calm && radar.showRings} props={{ center: product.site ?? loc, step: radar.ringStep, unit: fmt.units.distance, spokes: radar.ringSpokes }} />
      {!broadcasting && <Storm3d data={d} opening={opening} />}
      {layers.showTvs && !broadcasting && <RotationsNow detections={rotations} marks={marks} place={loc} selectedId={picked("cell")} onSelect={(id) => onSelect("cell", id)} />}
      <Measuring open={measuring} cells={d.cellList} onClose={onStopMeasuring} />
      {opening && marks.length > 0 && <MarksNow marks={marks} place={loc} now={opening.marksAt} area={opening.lead?.geometry} padding={padding} avoid={signs} detections={rotations} labels={!calm} />}
      {!broadcasting && <UserMarker lat={loc.lat} lon={loc.lon} storms={marks} />}
      <LayerPart load={countyNames} on={!broadcasting} props={{ alert: open ?? null }} />
      <LayerPart load={exits} on={!broadcasting} props={{ alert: open ?? null }} />
      {/* After the marker, which sets the map's own names anew when the place changes. */}
      {!broadcasting && open && <NamesNow alert={open} place={loc} paths={!calm && radar.showWarnings && radar.showTracks && !(marks.length > 0 && opening?.lead?.id === open.id)} />}
      {drawings && <OwnDrawing />}
    </MapView>
  );
});
