"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useEffectEvent, useRef } from "react";
import type { MapTilt } from "@/hooks/use-map-tilt";
import { type AirTilt, type AirView, type PictureNews } from "@/lib/broadcast/link";
import { START_PITCH } from "@/lib/map/style";
import { useAddonsStore } from "@/store/addons-store";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useGisStore } from "@/store/gis-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { usePaletteStore } from "@/store/palette-store";
import { useProStore } from "@/store/pro-store";
import { groundOnAir, useSickNow } from "@/store/sick-radar-store";
import { useLoop } from "../radar/loop-context";
import { fly } from "./air-flight";
import { useAirShared } from "./air-shared";
import { airLink, holdLink, NO_PICTURE, usePicture } from "./picture-window";
import { connectSettings, savedStores } from "./saved-stores";
import { useStudio, viewOf } from "./studio";

/** The settings the picture is made of, the same in both windows. (People's own radar layers go to every window by themselves: store/layer-store.ts.) */
const saved = savedStores({
  broadcast: useBroadcastStore,
  app: useAppStore,
  mapStyle: useMapStyleStore,
  draw: useDrawStore,
  layers: useGisStore,
  addons: useAddonsStore,
  palettes: usePaletteStore,
  pro: useProStore,
});

const session = { get: useAirStore.getState, set: (s: Partial<ReturnType<typeof useAirStore.getState>>) => useAirStore.setState(s), subscribe: useAirStore.subscribe };
const archive = {
  get: () => ({ at: useAppStore.getState().archiveAt }),
  set: ({ at }: { at?: number | null }) => useAppStore.setState({ archiveAt: at ?? null }),
  subscribe: (heard: (now: { at: number | null }, before: { at: number | null }) => void) =>
    useAppStore.subscribe((s, b) => {
      if (s.archiveAt !== b.archiveAt) heard({ at: s.archiveAt }, { at: b.archiveAt });
    }),
};

/** Where the map was moved to by hand in the other window, or how it was tilted, for the map in this one. */
type Moved = { view: AirView } | { tilt: AirTilt; ms?: number };
let heard: ((m: Moved) => void) | null = null;
/** Said while the map in this window was still loading. */
let early: Moved | null = null;
const hear = (m: Moved) => (heard ? heard(m) : (early = m));
let handView: (() => AirView | null) | null = null;
let tilt: (() => AirTilt | null) | null = null;
const shared = {
  session,
  archive,
  view: () => handView?.() ?? null,
  tilt: () => tilt?.() ?? null,
  onView: (view: AirView) => hear({ view }),
  onTilt: (tilt: AirTilt, ms?: number) => hear({ tilt, ms }),
};

/** The controls' end: what's changed here goes to the picture, and its state is kept in `usePicture`. */
export function useDeskLink(desk: string, ready: boolean) {
  useEffect(() => {
    if (!ready || typeof BroadcastChannel === "undefined") return;
    const link = connectSettings(
      {
        ...shared,
        role: "desk",
        desk,
        onScan: (scan) => usePicture.setState({ scan }),
        onPicture: (state, news) => usePicture.setState({ state, news, ...(news ? {} : { scan: null }) }),
      },
      saved,
    );
    holdLink(desk, link);
    return () => {
      holdLink(desk, null);
      link.close();
      usePicture.setState(NO_PICTURE);
    };
  }, [desk, ready]);
}

/** The picture's end. `there`: its controls are open in another window. */
export function usePictureLink(desk: string | null, { ready, full, newest, onDesk, onEnd }: { ready: boolean; full: boolean; newest: number | null; onDesk: (there: boolean) => void; onEnd: () => void }) {
  const lead = useAirShared((s) => s.lead?.id ?? null);
  const sick = useSickNow(groundOnAir);
  const news = useEffectEvent((): PictureNews => ({ width: window.innerWidth, height: window.innerHeight, full, lead, newest, sick: sick === "now", ...(sick === "past" && { sickBefore: true }) }));
  const told = useEffectEvent(onDesk);
  const ended = useEffectEvent(onEnd);
  useEffect(() => {
    if (!desk || !ready || typeof BroadcastChannel === "undefined") return;
    const link = connectSettings({ ...shared, role: "picture", desk, news: () => news(), onDesk: (there) => told(there), onEnd: () => ended() }, saved, 60);
    holdLink(desk, link);
    const sized = () => link.tell();
    window.addEventListener("resize", sized);
    return () => {
      window.removeEventListener("resize", sized);
      holdLink(desk, null);
      link.close();
    };
  }, [desk, ready]);
  useEffect(() => airLink()?.tell(), [lead, full, newest, sick]);
}

const SEND_MS = 80;
const TILT_MS = 700;

/** A flat map can't be turned: only in 3D is there a tilt to say. */
const tiltOf = (map: MlMap): AirTilt | null => (useMapStyleStore.getState().style.terrain3d ? { pitch: map.getPitch(), bearing: map.getBearing() } : null);
const tilted = ({ pitch, bearing }: Partial<AirTilt>) => (useMapStyleStore.getState().style.terrain3d && Number.isFinite(pitch) && Number.isFinite(bearing) ? { pitch, bearing } : {});

/** The map's end of either link: a map moved by hand moves the one in the other window. */
export function LinkedMap() {
  const studio = useStudio();
  const { map } = studio;
  const latest = useRef(studio);
  useEffect(() => {
    latest.current = studio;
  });
  useEffect(() => {
    if (!map) return;
    let sent = 0;
    const send = () => {
      const v = viewOf(latest.current);
      if (v) airLink()?.sendView({ ...v, ...tiltOf(map) });
      sent = performance.now();
    };
    const moved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent && performance.now() - sent > SEND_MS) send();
    };
    const rest = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) send();
    };
    // A flight goes on to its end first: a map that starts to tilt would stop where it is.
    let lean: { tilt: AirTilt; ms?: number } | null = null;
    const rested = () => {
      if (!lean || map.isMoving()) return;
      const { tilt, ms = 0 } = lean;
      lean = null;
      if (useMapStyleStore.getState().style.terrain3d) map.easeTo({ ...tilted(tilt), duration: Math.min(ms, 2000), essential: true });
    };
    const move = (m: Moved, duration = SEND_MS * 1.5) => {
      if ("tilt" in m) {
        lean = m;
        return rested();
      }
      lean = null;
      const { view: v } = m;
      if (![v?.lat, v?.lon, v?.zoom].every(Number.isFinite)) return;
      fly(map, "easeTo", { center: [v.lon, v.lat], zoom: v.zoom + latest.current.out.current, ...tilted(v), duration, easing: (x) => x, essential: true });
    };
    handView = () => {
      const v = useAirStore.getState().follow || useAirStore.getState().scene ? null : viewOf(latest.current);
      return v && { ...v, ...tiltOf(map) };
    };
    tilt = () => tiltOf(map);
    heard = move;
    // A map that's new goes straight there.
    if (early) move(early, 0);
    early = null;
    map.on("move", moved);
    map.on("moveend", rest);
    map.on("moveend", rested);
    return () => {
      handView = tilt = heard = null;
      map.off("move", moved);
      map.off("moveend", rest);
      map.off("moveend", rested);
    };
  }, [map]);
  return null;
}

/** In the picture's window: tells the controls which scan is on screen. */
export function LinkedScan() {
  const { loop } = useLoop();
  const at = loop.frames[loop.index]?.time ?? null;
  useEffect(() => {
    if (at != null) airLink()?.sendScan(at);
  }, [at]);
  return null;
}

/** Lays a tilted 3D map flat, or tilts it again, in both windows. */
export function tiltMap(tilt: MapTilt) {
  tilt.toggle();
  airLink()?.sendTilt({ pitch: tilt.flat ? START_PITCH : 0, bearing: 0 }, TILT_MS);
}

/** Moves the map from the controls (not by hand), in both windows. */
export function moveMap(studio: Parameters<typeof viewOf>[0], v: AirView) {
  if (!studio.map) return;
  useAirStore.setState({ follow: false, scene: null, tour: false });
  fly(studio.map, "flyTo", { center: [v.lon, v.lat], zoom: v.zoom + studio.out.current, duration: 1400, essential: true });
  airLink()?.sendView(v);
}
