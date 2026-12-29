"use client";

import type { Map as MlMap } from "maplibre-gl";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useSize } from "@/hooks/use-height";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { airMapStyle } from "@/lib/broadcast/map-style";
import { arrowOver } from "@/lib/broadcast/estimate";
import { airFormat, COVERED_BELOW } from "@/lib/broadcast/layout";
import { nearestFrame, zoomBy } from "@/lib/broadcast/scenes";
import { isDarkBasemap, resolveBasemap } from "@/lib/map/style";
import type { ExportLoopOptions } from "@/lib/radar/export-loop";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { DrawCanvas } from "../draw/draw-tools";
import { LoopProvider, useLoop } from "../radar/loop-context";
import { openingZoom } from "../radar/map-basics";
import { LayerFeeds } from "../radar/layer-feeds";
import { RadarMap } from "../radar/radar-map";
import type { Selection, SelectionKind } from "../radar/radar-selection";
import { useRadarData, type RadarData } from "../radar/use-radar-data";
import { AirPicture } from "./air-picture";
import { NOTHING_SHARED, useAirShared } from "./air-shared";
import { airScale, isThere, usePicture } from "./picture-window";
import { useDeskUi } from "./desk-ui";
import { useAir, useAirParts } from "./use-air";
import { useFurtherOut } from "./use-air-camera";
import { useSceneFlight } from "./use-scenes";
import { SickRadarWatch } from "./sick-on-air";

type Overlay = NonNullable<ExportLoopOptions["overlay"]>;

/** What the picture and its controls share: the radar, the map, and how the view on it is said to the other window. */
export interface Studio {
  data: RadarData;
  map: MlMap | null;
  setMap: (map: MlMap) => void;
  /** Draws the on-air graphics into an exported video, as they are at that moment. */
  overlay: RefObject<Overlay | null>;
  /** How much further out this map is than the one viewers see, being smaller. */
  out: RefObject<number>;
  /** The loop is being made into a video: nobody else moves it. */
  exporting: boolean;
  setExporting: (on: boolean) => void;
}

/** Null in the Pro view, which has panels in place of the radar map. */
const Ctx = createContext<Studio | null>(null);
export const useStudioMaybe = () => useContext(Ctx);
export function useStudio(): Studio {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStudio needs an AirStudio");
  return v;
}

/** The map's view, with the zoom it has in the picture's own window: what a scene keeps, and what goes to the other window. */
export function viewOf({ map, out }: Pick<Studio, "map" | "out">) {
  if (!map) return null;
  const c = map.getCenter();
  return { lat: c.lat, lon: c.lng, zoom: map.getZoom() - out.current };
}

/** The picture's window runs the loop; the preview beside the controls follows it. */
const useMirrors = () => usePicture((s) => isThere(s.state));

/** Makes the loop do what was decided at the controls, which may be in another window (store/air-store.ts). */
function LoopSession({ exporting, asleep }: { exporting: boolean; asleep: boolean }) {
  const { loop } = useLoop();
  const playing = useAirStore((s) => s.playing);
  const at = useAirStore((s) => s.at);
  const scan = usePicture((s) => s.scan);
  const mirrors = useMirrors();
  const runs = playing && !mirrors && !asleep;
  const { play, pause, setIndex, frames, ready, index } = loop;
  // The clock itself, not what the picture says of it: with no radar there's nothing playing.
  const clock = loop.playing || (loop.unavailable != null && runs);
  useEffect(() => {
    if (exporting || clock === runs) return;
    if (runs) play();
    else pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the loop's functions are new with every frame
  }, [exporting, clock, runs]);
  const shown = playing ? (mirrors ? scan : null) : at;
  const to = shown == null ? -1 : nearestFrame(frames, shown);
  // A preview that hasn't loaded that scan yet stays on the one it has.
  const go = !exporting && to >= 0 && to !== index && (!playing ? true : !!ready[to]);
  useEffect(() => {
    if (go) setIndex(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, to]);
  return null;
}

/** The radar behind the broadcast: its data, its loop and its map, for the picture and the controls below it. */
export function AirStudio({ asleep = false, children }: { /** Nobody sees the map: its loop stands still. */ asleep?: boolean; children: React.ReactNode }) {
  const [map, setMap] = useState<MlMap | null>(null);
  const [exporting, setExporting] = useState(false);
  const signs = useBroadcastStore((s) => s.signs);
  const setSigns = useBroadcastStore((s) => s.setSigns);
  const ownSigns = useMemo(() => ({ signs, setSigns }), [signs, setSigns]);
  const data = useRadarData({ map, chasersOpen: false, onAir: true, signs: ownSigns });
  const overlay = useRef<Overlay | null>(null);
  const out = useRef(0);
  const mirrors = useMirrors();
  // Fading from scan to scan draws the map many times a second. Viewers see it in their window; the small one beside the controls only changes over, so two maps cost little more than one.
  // While a warning leads, its arrow and "any minute" are about now: the hours ahead only come when somebody picks one.
  const leads = useAirShared((s) => s.lead != null);
  const options = { ...data.loopOptions, playsTo: leads ? ("now" as const) : null, ...(mirrors && { crossfade: false }) };
  const value = useMemo<Studio>(() => ({ data, map, setMap, overlay, out, exporting, setExporting }), [data, map, exporting]);
  return (
    <LoopProvider options={options}>
      <Ctx.Provider value={value}>
        <LayerFeeds data={data} />
        <LoopSession exporting={exporting} asleep={asleep} />
        {data.product.site && !data.archived && <SickRadarWatch icao={data.product.site.icao} />}
        {children}
      </Ctx.Provider>
    </LoopProvider>
  );
}

/** The map on air is a dark one, or satellite pictures. */
export function useDarkMap(satellite: boolean): boolean {
  const theme = useResolvedTheme();
  const basemap = useMapStyleStore((s) => s.style.basemap);
  return satellite || isDarkBasemap(resolveBasemap(basemap, theme));
}

const NO_PADDING = {};
const nothing = () => {};

/**
 * The picture itself: the radar map with the on-air graphics over it, as
 * large as the box it's put in. What belongs on the map, the outlines and the
 * towns, is drawn by AirMarks inside it, from what's shared here.
 *
 * `preview`: beside the controls, smaller than what viewers see but showing
 * as much. It goes on while the picture is held, so the next one can be made
 * ready in it.
 */
export function AirMap({ preview = false, tours = true, below = 0 }: { preview?: boolean; /** The tour's clock runs here. */ tours?: boolean; /** Covered by buttons at the foot, in window pixels. */ below?: number }) {
  const [sizeRef, size] = useSize<HTMLDivElement>();
  return (
    <div ref={sizeRef} className="absolute inset-0 isolate overflow-hidden">
      {size.width > 0 && size.height > 0 && <Picture size={size} preview={preview} tours={tours} below={below} />}
    </div>
  );
}

function Picture({ size, preview, tours, below }: { size: { width: number; height: number }; preview: boolean; tours: boolean; below: number }) {
  const { data: d, map, setMap, overlay: overlayRef, out: outRef, exporting } = useStudio();
  const { loop } = useLoop();
  const playing = useAirStore((s) => s.playing);
  const mirrors = useMirrors();
  const path = useAirParts().path;
  const drawing = useDrawStore((s) => s.open);
  const news = usePicture((s) => s.news);
  const tall = useBroadcastStore((s) => s.format === "tall");
  const drawings = useBroadcastStore((s) => s.parts.drawing);
  const [selection, setSelection] = useState<Selection | null>(null);

  // A smaller map shows as much as the picture by being further out.
  const { k } = airFormat(size.width, size.height);
  const out = preview ? zoomBy(k, airScale(news, tall)) : 0;
  useEffect(() => {
    outRef.current = out;
  }, [out, outRef]);

  const scene = useSceneFlight({ map, out, tours, pictures: preview || tours });
  const { loc, placeName, radar } = d;
  const place = useMemo(() => ({ lat: loc.lat, lon: loc.lon, name: placeName }), [loc.lat, loc.lon, placeName]);
  const dark = useDarkMap(radar.satelliteMap);
  // The preview's own clock stands still while it follows the picture's.
  const runs = useMemo(() => (mirrors ? { ...loop, playing: playing && !loop.unavailable } : loop), [mirrors, loop, playing]);
  const zoom = openingZoom(d) + out;
  const { lead, warnings, state, nearby, timeZone, motion, named, now, archived, still, moved, format, layout, overlay } = useAir({
    map,
    loop: runs,
    family: d.product.family,
    place,
    all: d.alerts.all,
    openingZoom: zoom,
    scene,
    timeZone: d.timeZone ?? undefined,
    dark,
    size,
    below,
    holds: !preview,
    clip: exporting,
  });
  const follow = useAirStore((s) => s.follow);
  useFurtherOut({ map, out, leads: follow && !scene && !!lead?.geometry });
  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay, overlayRef]);

  // The marks on the map.
  const town = loc.name === "My location" ? null : loc.name.split(",")[0]!.trim();
  const here = useMemo(() => (town ? { name: town, lat: loc.lat, lon: loc.lon } : null), [town, loc.lat, loc.lon]);
  const { W, H } = format;
  // The marks keep off the map's credit too.
  const taken = layout ? JSON.stringify([...layout.taken, ...layout.parts.filter((p) => p.part === "credit").map((p) => p.box)]) : null;
  const frame = useMemo(
    () => (taken ? { W, H, k: format.k, taken: JSON.parse(taken), floor: Math.min(H / W > 1.6 ? H * (1 - COVERED_BELOW) : H, H - below / format.k) } : null),
    [taken, W, H, format.k, below],
  );
  const estimate = path && radar.showTracks && arrowOver(loop.drawn.frames[loop.drawn.index]);
  useEffect(() => {
    useAirShared.setState({ lead, motion: motion ?? null, named, warnings, state, nearby, scene: scene?.name ?? null, place: here, dark, estimate, archived, timeZone, now, frame });
  }, [lead, motion, named, warnings, state, nearby, scene?.name, here, dark, estimate, archived, timeZone, now, frame]);
  useEffect(() => () => useAirShared.setState(NOTHING_SHARED, true), []);

  const select = useCallback((kind: SelectionKind, id: string) => {
    if (!useDeskUi.getState().buttons) return;
    setSelection({ kind, id });
    // The warning someone clicks leads the picture.
    if (kind === "alert") useAirStore.getState().setPick({ id });
  }, []);
  return (
    <>
      <RadarMap data={d} opening={null} selection={selection} onSelect={select} onReady={setMap} padding={NO_PADDING} measuring={false} onStopMeasuring={nothing} onAir={airMapStyle} drawings={drawings} zoom={zoom} />
      {drawing && <DrawCanvas map={map} />}
      <AirPicture layout={layout} held={still ? map : null} moved={moved} />
    </>
  );
}
