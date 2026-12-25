"use client";

import type { Map as MlMap, StyleSpecification } from "maplibre-gl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLang, useT } from "@/lib/i18n/use-t";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { useStreetKinds } from "@/hooks/use-street-kinds";
import { dressStyle, type DressedStyle } from "@/lib/map/dress";
import { FlatCamera } from "@/lib/map/flat-camera";
import { loadStyle } from "@/lib/map/load-style";
import type { FramedMap } from "@/lib/map-framer";
import { clampPadding, type Padding } from "@/lib/map/padding";
import { basemapUrl, groundOf, isDarkBasemap, resolveBasemap } from "@/lib/map/style";
import { ownMapOn } from "@/lib/own-map/switch";
import { useMapStyleStore } from "@/store/map-style-store";
import { LayerPart } from "../map/layers/layer-part";
import { loadOwnMap } from "../map/own-map-code";
import { arrowsOf, marksOf, openingZoom, useRotations, useStandsIn, useTown, type MadeMap } from "./map-basics";
import type { RadarMapProps } from "./radar-map";
import { radarMap } from "./radar-map-code";
import { StandIn } from "./stand-in";
import type { RadarData } from "./use-radar-data";

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const noSubscribe = () => () => {};
/** The map's code waits this long at most for the picture to be seen: starting it holds a slow phone up for a third of a second, just when the warnings come in. */
const PICTURE_FIRST_MS = 900;

interface Props extends Omit<RadarMapProps, "before" | "onNoMap" | "onMap" | "padding"> {
  padding: Padding;
  /** Something to look at is made, and nothing of it has been drawn: the time to say where it opens. First the camera before the map, then the map (`goesOn`: where that one stood). */
  onMap: (map: FramedMap, goesOn: boolean) => void;
  /** The map shows a view of use-warning-frame's, which has its own padding. */
  framed: boolean;
  /** It opens turned or tilted (as the page was before it loaded itself again): a flat picture can't show that. */
  tilted: boolean;
}

/**
 * The radar's map, and in its place at once a picture of the same view: land, the newest scan and the warnings
 * (./stand-in), on a camera of its own. It needs neither the map library nor its worker; those are asked for beside it.
 * The map is then made where the camera stands and takes the picture over. A finger that moves it before that isn't
 * lost: it moves the camera, and then the map until it lets go.
 */
export function MapStage({ onMap, framed, tilted, ...props }: Props) {
  const t = useT();
  const { data, opening, padding, calm = null } = props;
  const { loc } = data;
  // Said once, for the first map: a later one has the page's settings as they are by then.
  const standsIn = useStandsIn(data);
  const [first] = useState(standsIn && !tilted);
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
  useLayoutEffect(() => {
    if (!early || framed) return;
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
  const before = useMemo(() => (over || !camera ? null : { state: camera.state, onMade }), [over, camera, onMade]);
  const end = useCallback(() => setOver(true), []);
  const mapMade = useCallback((map: MlMap) => onMap(map, !!before), [onMap, before]);
  useDrags(host, early, made?.map ?? null);

  const marks = marksOf(data, opening);
  const arrows = useMemo(() => arrowsOf(marks), [marks]);
  const rotations = useRotations(data, calm, arrows);
  const { ground, dressed } = useEarlyLand(data, !!early && !over);
  return (
    <>
      <div ref={host} className="absolute inset-0 touch-none overflow-hidden" style={{ background: ground }} />
      {!over && camera && <StandIn on={camera} map={made?.map ?? null} dressed={made?.dressed ?? dressed} data={data} marks={marks} rotations={rotations} onEnd={end} onLand={onLand} />}
      {next && (
        <LayerPart
          load={radarMap}
          props={{ ...props, onMap: mapMade, before, onNoMap: end }}
          says={{ loading: t("Loading map"), failed: t("This couldn't be loaded. Check your connection."), card: "label absolute inset-x-0 top-1/2 mx-auto w-fit max-w-72 rounded-md bg-surface-2 px-2.5 py-1.5" }}
        />
      )}
    </>
  );
}

/** The land's look before the map asks for it, and the ground's colour. */
function useEarlyLand(data: RadarData, wanted: boolean): { ground: string; dressed: DressedStyle | null } {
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
    const coming = own ? loadOwnMap().then((m) => (m.startOwnMap(), m.ownStyle({ look: id, lang, origin: window.location.origin }))) : loadStyle(basemapUrl(id, MAPTILER_KEY), stop.signal);
    coming.then(
      (style) => !stop.signal.aborted && setRaw({ id, style }),
      () => {}, // the map asks again, and has its own ways when that fails
    );
    return () => stop.abort();
  }, [wanted, own, id, lang]);
  const dressed = useMemo(() => (wanted && raw?.id === id ? dressStyle(raw.style, { style: chosen, dark: isDarkBasemap(id), town, streets, clear: true }) : null), [wanted, raw, id, chosen, town, streets]);
  return { ground: groundOf(id, chosen), dressed };
}

/** One finger or the mouse moves the camera before the map, and the map itself from the moment it's there until it lets go. */
function useDrags(host: React.RefObject<HTMLDivElement | null>, camera: FlatCamera | null, map: MlMap | null) {
  const to = useRef({ camera, map });
  useLayoutEffect(() => {
    to.current = { camera, map };
  }, [camera, map]);
  useEffect(() => {
    const el = host.current?.parentElement;
    if (!el) return;
    let held: { id: number; x: number; y: number; on: FlatCamera } | null = null;
    const down = (e: PointerEvent) => {
      const { camera } = to.current;
      // What lies over the map has its own presses. A second finger: the first one goes on alone.
      if (held || !camera || e.button !== 0 || !(e.target instanceof Element) || (e.target !== host.current && !e.target.closest("[data-map]"))) return;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, on: camera };
      camera.grab(e);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== held?.id) return;
      const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
      [held.x, held.y] = [e.clientX, e.clientY];
      const { camera, map } = to.current;
      if (camera) camera.drag(dx, dy, e);
      else map?.panBy([-dx, -dy], { duration: 0 });
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== held?.id) return;
      held.on.letGo(e);
      held = null;
    };
    el.addEventListener("pointerdown", down);
    // On the window: what was pressed may lie under the map by now.
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [host]);
}
