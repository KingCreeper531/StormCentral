"use client";

import type { Map as MlMap, StyleSpecification } from "maplibre-gl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLang, useT } from "@/lib/i18n/use-t";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import { dressStyle, type DressedStyle } from "@/lib/map/dress";
import { FlatCamera, placeAt, type Spot } from "@/lib/map/flat-camera";
import { mapFirst } from "@/lib/early";
import { SLOW_AFTER_MS, SLOW_WORDS, WORDS_AFTER_MS } from "@/lib/loading-words";
import { useCanDraw } from "@/lib/map/can-draw";
import { loadStyle } from "@/lib/map/load-style";
import type { NowcastMap } from "@/hooks/use-nowcast";
import type { FramedMap } from "@/lib/map-framer";
import { clampPadding, type Padding } from "@/lib/map/padding";
import { basemapUrl, groundOf, isDarkBasemap, resolveBasemap } from "@/lib/map/style";
import { ownMapOn } from "@/lib/own-map/switch";
import { setTapped } from "@/lib/tapped";
import { useMapStyleStore } from "@/store/map-style-store";
import { LayerPart } from "../map/layers/layer-part";
import { TVS_LAYER } from "../map/layers/tvs-style";
import { mapAlive } from "../map/map-context";
import { loadOwnMap } from "../map/own-map-code";
import { arrowsOf, marksOf, openingZoom, useRotations, useStandsIn, useTown, type MadeMap } from "./map-basics";
import type { RadarMapProps } from "./radar-map";
import { radarMap } from "./radar-map-code";
import { EarlyPlace } from "./early-place";
import { pressedRotation, pressedWarnings } from "./pressed";
import { StandIn } from "./stand-in";
import type { Zooms } from "./tools";
import { useEarlyGestures } from "./use-early-gestures";
import { worthMoving } from "./use-radar-camera";
import type { RadarData } from "./use-radar-data";

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const noSubscribe = () => () => {};
/** The map's code waits this long at most for the picture to be seen: starting it holds a slow phone up for a third of a second, just when the warnings come in. */
const PICTURE_FIRST_MS = 900;

interface Props extends Omit<RadarMapProps, "before" | "onNoMap" | "onMap" | "padding"> {
  padding: Padding;
  /** Something to look at is made, and nothing of it has been drawn: the time to say where it opens. First the camera before the map, then the map (`goesOn`: where that one stood). */
  onMap: (map: FramedMap & Zooms & NowcastMap, goesOn: boolean) => void;
  /** The map shows a view of use-warning-frame's, which has its own padding; `reframe` fits that view again. */
  framed: boolean;
  reframe: () => void;
  /** It opens turned or tilted (as the page was before it loaded itself again): a flat picture can't show that. */
  tilted: boolean;
}

/**
 * The radar's map, and in its place at once a picture of the same view: land, the newest scan and the warnings
 * (./stand-in), on a camera of its own. It needs neither the map library nor its worker; those are asked for beside it.
 * The map is then made where the camera stands and takes the picture over. Fingers and the zoom buttons before
 * that aren't lost: they move the camera, and then the map (./use-early-gestures).
 */
export function MapStage({ onMap, framed, reframe, tilted, ...props }: Props) {
  const t = useT();
  const { data, opening, padding, calm = null } = props;
  const { loc } = data;
  // Said once, for the first map: a later one has the page's settings as they are by then.
  const standsIn = useStandsIn(data);
  // Where a device can't draw the map, what says so is there at once.
  const canDraw = useCanDraw();
  const [first] = useState(standsIn && !tilted && canDraw);
  const [over, setOver] = useState(!first);
  const host = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<FlatCamera | null>(null);
  const [made, setMade] = useState<MadeMap | null>(null);
  /** The picture is seen, or takes too long: now the map. */
  const [next, setNext] = useState(!first);
  const onLand = useCallback(() => void setTimeout(() => setNext(true)), []);
  useEffect(() => {
    const id = setTimeout(() => setNext(true), PICTURE_FIRST_MS);
    return () => clearTimeout(id);
  }, []);
  // Without a picture the map is what shows a warning first: all the country's others would hold a slow phone up before it.
  const mapThere = useRef(() => {});
  useLayoutEffect(() => {
    if (first) return;
    mapFirst(new Promise<void>((ok) => (mapThere.current = ok)));
    return () => mapThere.current();
  }, [first]);
  const zoom = openingZoom(data);
  const begin = useRef({ center: [loc.lon, loc.lat] as [number, number], zoom, padding, onMap });
  useLayoutEffect(() => {
    if (!first) return;
    const c = new FlatCamera(host.current!, begin.current);
    begin.current.onMap(c, false);
    setCamera(c);
    const watch = new ResizeObserver(() => c.resized());
    watch.observe(host.current!);
    return () => watch.disconnect();
  }, [first]);

  // As the map's own: what covers its edges, and another place.
  const early = made ? null : camera;
  const refit = useRef(reframe);
  useLayoutEffect(() => {
    refit.current = reframe;
  });
  useLayoutEffect(() => {
    if (!early) return;
    if (framed) {
      // The rules for that view hear of the new edges after this, and mostly do it themselves (./use-radar-camera waits as well).
      const id = requestAnimationFrame(() => worthMoving(early.getPadding(), padding) && refit.current());
      return () => cancelAnimationFrame(id);
    }
    const { clientWidth, clientHeight } = early.getContainer();
    early.jumpTo({ padding: clampPadding(padding, clientWidth, clientHeight) });
  }, [early, framed, padding]);
  const at = useRef(loc);
  useLayoutEffect(() => {
    if (at.current.lat === loc.lat && at.current.lon === loc.lon) return;
    at.current = loc;
    early?.jumpTo({ center: [loc.lon, loc.lat] });
  }, [early, loc]);

  const onMade = useCallback((m: MadeMap | null) => (m ? setMade(m) : setOver(true)), []);
  // Also for a map that's tried again after the first couldn't start: it opens where the picture stood.
  const before = useMemo(() => camera && { state: camera.state, onMade: over ? undefined : onMade }, [over, camera, onMade]);
  const end = useCallback(() => {
    mapThere.current();
    setOver(true);
  }, []);
  const mapMade = useCallback((map: MlMap) => onMap(map, !!before?.onMade), [onMap, before]);
  const marks = marksOf(data, opening);
  const arrows = useMemo(() => arrowsOf(marks), [marks]);
  const rotations = useRotations(data, opening, calm, arrows);
  const { onSelect, measuring } = props;
  // A tap is answered from the picture itself: the map may be a while, and hears nothing of what came before it.
  const onTap = (spot: Spot, heard: boolean) => {
    const on = made?.map ?? camera;
    if (!on || measuring || (made && (!mapAlive(made.map) || (heard && answersItself(made.map, spot))))) return;
    const cell = pressedRotation({ detections: rotations, marks, place: loc }, on, spot);
    if (cell) return onSelect("cell", cell);
    const { drawn, map: alerts, all } = data.alerts;
    const ids = drawn ? pressedWarnings(alerts, on, spot) : [];
    if (!ids[0] || !all.some((a) => a.id === ids[0])) return;
    const { lat, lon } = placeAt(on, spot);
    // The opened one names the others there (./also-here), as from the map.
    setTapped({ ids, at: { lat, lng: lon }, was: alerts, alerts, open: (id) => onSelect("alert", id) });
    onSelect("alert", ids[0]);
  };
  useEarlyGestures(host, early, made?.map ?? null, !over && !measuring, onTap);
  const { ground, dressed, dark } = useEarlyLand(data, !!early && !over);
  const { onReady } = props;
  const [there, setThere] = useState(!first);
  // As without a picture (shell/map-loading): it says so when the map takes long.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (there) return;
    const id = setTimeout(setSlow, WORDS_AFTER_MS + SLOW_AFTER_MS, true);
    return () => clearTimeout(id);
  }, [there]);
  const ready = useCallback(
    (map: MlMap) => {
      mapThere.current();
      onReady(map);
      setThere(true);
    },
    [onReady],
  );
  return (
    <>
      <div ref={host} className="absolute inset-0 touch-none overflow-hidden" style={{ background: ground }} />
      {!over && camera && <StandIn on={camera} map={made?.map ?? null} dressed={made?.dressed ?? dressed} data={data} marks={marks} rotations={rotations} onEnd={end} onLand={onLand} />}
      {next && (
        <LayerPart
          load={radarMap}
          urgent
          props={{ ...props, onReady: ready, onMap: mapMade, before, onNoMap: end }}
          says={{ loading: t(slow ? SLOW_WORDS : "Loading map"), failed: t(over ? "This couldn't be loaded. Check your connection." : "The map couldn't be loaded, this is only a picture of it. Check your connection."), card: "label pointer-events-none absolute top-[calc(var(--map-tools-top,12px)_+_2.25rem)] left-[var(--map-tools-left,10px)] z-[33] max-w-72 rounded-md bg-surface-2 px-2.5 py-1.5" }}
        />
      )}
      {!over && camera && <EarlyPlace on={made?.map ?? camera} place={loc} storms={marks} dark={dark} there={there} />}
    </>
  );
}

/** The map has something under this spot that answers a press by itself. */
function answersItself(map: MlMap, { x, y }: Spot): boolean {
  const layers = ["warn-fill", TVS_LAYER].filter((id) => mapAlive(map) && map.getLayer(id));
  return !!layers.length && map.queryRenderedFeatures([x, y], { layers }).length > 0;
}

/** The land's look before the map asks for it, and the ground's colour. */
function useEarlyLand(data: RadarData, wanted: boolean): { ground: string; dressed: DressedStyle | null; dark: boolean } {
  const theme = useResolvedTheme();
  const chosen = useMapStyleStore((s) => s.style);
  const lang = useLang();
  const own = useSyncExternalStore(noSubscribe, ownMapOn, () => false) && !MAPTILER_KEY;
  const id = resolveBasemap(chosen.basemap, theme);
  const town = useTown(data);
  const streets = useStreetKinds(false);
  const [raw, setRaw] = useState<{ id: string; style: StyleSpecification } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    const coming = own ? loadOwnMap().then((m) => (m.startOwnMap(() => useMapStyleStore.getState().style.buildings3d), m.ownStyle({ look: id, lang, origin: window.location.origin }))) : loadStyle(basemapUrl(id, MAPTILER_KEY), stop.signal);
    coming.then(
      (style) => !stop.signal.aborted && setRaw({ id, style }),
      () => {}, // the map asks again, and has its own ways when that fails
    );
    return () => stop.abort();
  }, [wanted, own, id, lang]);
  const dressed = useMemo(() => (wanted && raw?.id === id ? dressStyle(raw.style, { style: chosen, dark: isDarkBasemap(id), town, streets, clear: true }) : null), [wanted, raw, id, chosen, town, streets]);
  return { ground: groundOf(id, chosen), dressed, dark: isDarkBasemap(id) };
}
