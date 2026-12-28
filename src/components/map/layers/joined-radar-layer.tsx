"use client";

import { useQuery } from "@tanstack/react-query";
import { Marker, type Map as MlMap, type MapMouseEvent } from "maplibre-gl";
import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useNow } from "@/hooks/use-now";
import { usePageHidden } from "@/hooks/use-page-hidden";
import { useSafeColors } from "@/hooks/use-safe-colors";
import type { BBox, LatLon } from "@/lib/geo";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { areaAt } from "@/lib/radar/areas";
import type { RadarFrame } from "@/lib/radar/frames";
import { fetchJoinedList, JoinedPieces, savesData, watchConnection } from "@/lib/radar/joined-client";
import { SEES_KM } from "@/lib/radar/joined";
import { JoinedLayer } from "@/lib/radar/joined-layer";
import { drawnSites, isSummer, JOINED_SOON_ZOOM, JOINED_WEST, JOINED_ZOOM, LIST_MAX_AGE_MS, momentOf, readAt, scansAt, scansToShow, shareOf, sitesInView, type JoinedScan, type LoadedScan } from "@/lib/radar/joined-view";
import { calledBy, clearOwnMap, isUp, setOwnMap, useOwnMap, type OwnMapState } from "@/store/own-map-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { RELEASE_HIDDEN_MS } from "./radar-layer";

const LIST_MS = 20_000;
/** To save data; and how often a server that has none is asked again. */
const LIST_SLOW_MS = 60_000;
const LIST_NONE_MS = 10 * 60_000;
/** The first scans go up together, but one that takes this long doesn't hold up the others. */
const WAIT_MS = 2_500;
/** While the map is dragged, what's in view is worked out this often. */
const MOVE_MS = 250;
/** What was tapped is read out this long. */
const TAP_MS = 12_000;
/** Zooming out, ours stays a little further than it came: a hand on the edge of zoom 8 doesn't switch back and forth. */
const STAY_ZOOM = JOINED_ZOOM - 0.1;

interface View {
  bbox: BBox;
  zoom: number;
  moving: boolean;
}

function useView(map: MlMap | null): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = (moving: boolean) => {
      const b = map.getBounds();
      setView({ bbox: { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, zoom: map.getZoom(), moving });
    };
    const onMove = () => {
      timer ??= setTimeout(() => {
        timer = null;
        if (mapAlive(map)) look(map.isMoving());
      }, MOVE_MS);
    };
    const onEnd = () => look(false);
    look(false);
    map.on("move", onMove);
    map.on("moveend", onEnd);
    return () => {
      if (timer) clearTimeout(timer);
      if (!mapAlive(map)) return;
      map.off("move", onMove);
      map.off("moveend", onEnd);
    };
  }, [map]);
  return view;
}

/** The ring on the map where it was tapped. */
function ring(): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "width:18px;height:18px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1.5px #000,inset 0 0 0 1.5px #000;pointer-events:none";
  return el;
}

const hovers = () => window.matchMedia("(hover: hover)").matches;

const NONE: readonly JoinedScan[] = [];

interface Props {
  frames: readonly RadarFrame[];
  index: number;
  opacity: number;
  smooth: boolean;
  /** Storms are moved from where the radars saw them to where they should be at the frame's time. */
  move: boolean;
  /** Per frame whether our scans for it are in (or aren't coming); null while NOAA's map is all there is to wait for. */
  onReady: (ready: readonly boolean[] | null) => void;
}

/**
 * Our own radar map (Experiment) over NOAA's: the list of scans, the ones for what's on screen and for the loop, and
 * the layer that draws them (lib/radar/joined-layer). Each frame of the loop shows, of every radar, the newest scan at
 * that time, and the newest frame shows the present second. NOAA's map stays under it and shows by itself whenever ours doesn't.
 */
export function JoinedRadarLayer({ frames, index, opacity, smooth, move, onReady }: Props) {
  const { map } = useMapContext();
  const view = useView(map);
  const hidden = usePageHidden(RELEASE_HIDDEN_MS);
  const now = useNow(15_000);
  const safe = useSafeColors();
  const saves = useSyncExternalStore(watchConnection, savesData, () => false);
  /** Counts the scans that came in. */
  const [tick, came] = useReducer((n: number) => n + 1, 0);
  const [pieces] = useState(() => new JoinedPieces(came));
  const [layer] = useState(() => new JoinedLayer());

  const summer = isSummer(now);

  const query = useQuery({
    queryKey: ["joined-radar"],
    queryFn: ({ signal }) => fetchJoinedList(signal),
    enabled: !IS_STATIC_BUNDLE && !summer,
    refetchInterval: (q) => (q.state.data === null ? LIST_NONE_MS : saves ? LIST_SLOW_MS : LIST_MS),
    staleTime: LIST_MS / 2,
    retry: 1,
  });

  useEffect(() => {
    if (!map) return;
    layer.attach(map, SLOTS.radar);
    return () => layer.detach(mapAlive(map));
  }, [layer, map]);
  useEffect(() => () => pieces.stop(), [pieces]);
  useEffect(() => clearOwnMap, []);

  // ── What there is, and what's in view ─────────────────────────────────────
  const list = query.data?.list ?? null;
  const clock = query.data?.clock ?? 0;
  /** The present, by the server's clock. */
  const present = now + clock;
  const old = !!list && present - list.time > LIST_MAX_AGE_MS;
  const sites = useMemo(() => (list && !old && !summer ? drawnSites(list) : []), [list, old, summer]);
  const bbox = view?.bbox;
  const inView = useMemo(() => (bbox && sites.length ? sitesInView(sites, bbox) : []), [sites, bbox]);
  const zoom = view?.zoom ?? 0;
  const [on, setOn] = useState(false);
  const near = zoom >= (on ? STAY_ZOOM : JOINED_ZOOM);
  const soon = zoom >= JOINED_SOON_ZOOM;

  // To save data, or because the loop would stand still for them, only the newest frame gets our scans.
  const slow = tick >= 0 && pieces.slow;
  const few = saves || slow;
  const newest = useMemo(() => frames.findLastIndex((f) => !f.forecast), [frames]);
  /** Per frame its scans and the moment they're shown for; none where NOAA's map (or a forecast) stays by itself. */
  const plan = useMemo(
    () =>
      frames.map((f, i) => {
        if (!list || f.forecast || (few && i !== newest)) return { at: f.time, scans: NONE };
        const at = momentOf(f, i === newest, present);
        return { at, scans: scansAt(list, inView, at) };
      }),
    [frames, newest, list, inView, few, present],
  );
  const current = plan[index];

  // ── Loading ───────────────────────────────────────────────────────────────
  const shown = useRef<readonly LoadedScan[]>([]);
  useEffect(() => {
    if (!soon) return pieces.want([]);
    // What's on screen stays until something newer is in.
    const first = [...(current?.scans ?? NONE), ...(plan[newest]?.scans ?? NONE), ...shown.current];
    // The rest of the loop loads once the map stands still, the newest frames first.
    if (hidden) pieces.want(first);
    else pieces.want(first, plan.toReversed().flatMap((f) => f.scans), !near || view?.moving);
  }, [pieces, plan, current, newest, near, soon, hidden, view?.moving]);

  // ── Drawing ───────────────────────────────────────────────────────────────
  const settled = tick >= 0 && !!current && current.scans.every((s) => pieces.settled(s.key));
  const wanted = near && !old && !!list && inView.length > 0;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => setWaited(true), WAIT_MS);
    return () => {
      clearTimeout(timer);
      setWaited(false);
    };
  }, [wanted]);
  // (`tick`: what's in changes without anything else changing.) All of the first scans together; from then on it stays up while there's something of it to show.
  const turnOn = wanted && (on || settled || waited);
  if (turnOn !== on) setOn(turnOn);

  /** The moment on screen, and what reads the value at a place anew when that changes. */
  const moment = useRef(0);
  const reader = useRef<() => void>(() => {});
  useEffect(() => {
    const scans = current && soon ? scansToShow(current.scans, current.at, shown.current, (key) => pieces.get(key)) : [];
    // While the first ones for another place load, the ones on screen stay.
    if (scans.length || current?.scans.length === 0 || !soon) shown.current = scans;
    moment.current = current?.at ?? 0;
    layer.turn(on);
    layer.show(shown.current, moment.current);
    layer.hold(plan.flatMap((f) => f.scans.flatMap((s) => pieces.get(s.key) ?? [])));
    reader.current();
  }, [layer, pieces, plan, current, soon, on, tick]);
  useEffect(() => layer.setOpacity(opacity), [layer, opacity]);
  useEffect(() => layer.setSmooth(smooth), [layer, smooth]);
  useEffect(() => layer.setSafe(safe), [layer, safe]);
  useEffect(() => layer.setMove(move), [layer, move]);

  // ── For the loop: which frames are ready ──────────────────────────────────
  const ready = useMemo(() => {
    void tick;
    return on && !hidden ? plan.map((f) => f.scans.every((s) => pieces.settled(s.key))).join() : "";
  }, [on, pieces, hidden, plan, tick]);
  useEffect(() => onReady(ready ? ready.split(",").map((r) => r === "true") : null), [onReady, ready]);
  useEffect(() => () => onReady(null), [onReady]);

  // ── The words around the map ──────────────────────────────────────────────
  const forecast = !!frames[index]?.forecast;
  const middle = bbox && { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 };
  // Not in Alaska, Hawaii or Canada, which are west of it as well.
  const west = !!middle && middle.lon < JOINED_WEST + 3 && areaAt(middle, SEES_KM) === "conus";
  const has = !!current?.scans.length;
  let state: OwnMapState = "loading";
  if (query.data === null || IS_STATIC_BUNDLE) state = "missing";
  else if (!layer.works) state = "unable";
  else if (forecast || !view) state = "off";
  else if (summer) state = "summer";
  else if (old || (!list && query.isError)) state = "old";
  else if (list && !inView.length) state = west ? "west" : "outside";
  else if (!near) state = "far";
  else if (few && index !== newest) state = saves ? "saving" : "slow";
  else if (list && !has) state = index === newest ? "old" : "past";
  else if (on) state = "shown";
  useEffect(() => {
    const scans = state === "shown" ? shown.current : [];
    // None of them could be loaded, or not yet: it's NOAA's map all the same.
    const none = settled ? "old" : "loading";
    // (Those of the place before stay up until the first for this one is in.)
    const here = scans.some((s) => current?.scans.some((c) => c.site.id === s.site.id));
    const told = state !== "shown" ? state : !here ? none : bbox ? calledBy(shareOf(scans, moment.current, bbox, move), useOwnMap.getState().state) : state;
    setOwnMap({ state: told, times: scans.map((s) => s.time), moved: move && index === newest, frame: frames[index]?.time ?? 0, clock });
  }, [state, settled, tick, current, frames, index, newest, move, bbox, clock]);

  // ── The value under the pointer, or where the map was tapped ──────────────
  const showing = useOwnMap((s) => isUp(s.state));
  useEffect(() => {
    if (!map || !showing) return;
    let place: LatLon | null = null;
    let raf = 0;
    let marker: Marker | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const read = () => {
      raf = 0;
      setOwnMap({ reading: place ? (readAt(shown.current, moment.current, place, move) ?? "noaa") : null });
    };
    reader.current = read;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      marker?.remove();
      marker = null;
      place = null;
      raf ||= requestAnimationFrame(read);
    };
    const onPoint = (e: MapMouseEvent) => {
      // A finger's tap also comes as a pointer that moved there: the tap below is the one to go by.
      if (marker || !hovers()) return;
      place = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      raf ||= requestAnimationFrame(read);
    };
    const onTap = (e: MapMouseEvent) => {
      const { pointerType } = e.originalEvent as PointerEvent;
      if (pointerType === "mouse" || (hovers() && pointerType !== "touch")) return;
      clear();
      place = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      marker = new Marker({ element: ring() }).setLngLat(e.lngLat).addTo(map);
      timer = setTimeout(clear, TAP_MS);
    };
    const onLeave = () => !marker && clear();
    map.on("mousemove", onPoint);
    map.on("mouseout", onLeave);
    map.on("click", onTap);
    return () => {
      reader.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      marker?.remove();
      setOwnMap({ reading: null });
      if (!mapAlive(map)) return;
      map.off("mousemove", onPoint);
      map.off("mouseout", onLeave);
      map.off("click", onTap);
    };
  }, [map, showing, move]);
  return null;
}
