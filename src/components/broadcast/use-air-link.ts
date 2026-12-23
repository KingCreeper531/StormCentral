"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { connectAirLink, type AirView, type PictureNews } from "@/lib/broadcast/link";
import { useAddonsStore } from "@/store/addons-store";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useGisStore } from "@/store/gis-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { usePaletteStore } from "@/store/palette-store";
import { useProStore } from "@/store/pro-store";
import { useLoop } from "../radar/loop-context";
import { useAirShared } from "./air-shared";
import { airLink, holdLink, NO_PICTURE, usePicture } from "./picture-window";
import { useStudio, viewOf } from "./studio";

interface SavedStore {
  /** Missing where nothing can be saved. */
  persist?: { rehydrate: () => unknown };
  setState: (partial: object) => unknown;
  subscribe: (heard: () => void) => () => void;
}

/** The settings the picture is made of. Changed at the controls, the picture's window reads them again. */
const STORES: Record<string, SavedStore> = {
  broadcast: useBroadcastStore,
  app: useAppStore,
  mapStyle: useMapStyleStore,
  draw: useDrawStore,
  layers: useGisStore,
  addons: useAddonsStore,
  palettes: usePaletteStore,
  pro: useProStore,
};
const KEYS = Object.keys(STORES);

const session = { get: useAirStore.getState, set: (s: Partial<ReturnType<typeof useAirStore.getState>>) => useAirStore.setState(s), subscribe: useAirStore.subscribe };
const archive = {
  get: () => ({ at: useAppStore.getState().archiveAt }),
  set: ({ at }: { at?: number | null }) => useAppStore.setState({ archiveAt: at ?? null }),
  subscribe: (heard: (now: { at: number | null }, before: { at: number | null }) => void) =>
    useAppStore.subscribe((s, b) => {
      if (s.archiveAt !== b.archiveAt) heard({ at: s.archiveAt }, { at: b.archiveAt });
    }),
};

/** Where the map was moved to by hand in the other window, for the map in this one. */
const listeners = new Set<(v: AirView) => void>();
let handView: (() => AirView | null) | null = null;
const shared = {
  session,
  archive,
  view: () => handView?.() ?? null,
  onView: (v: AirView) => listeners.forEach((l) => l(v)),
};

/** The controls' end: what's changed here goes to the picture, and its state is kept in `usePicture`. */
export function useDeskLink(desk: string, ready: boolean) {
  useEffect(() => {
    if (!ready || typeof BroadcastChannel === "undefined") return;
    const link = connectAirLink({
      ...shared,
      role: "desk",
      desk,
      // Written down as they are here: another tab of the app may have saved its own since.
      keep: () => KEYS.filter((k) => STORES[k]!.persist).map((k) => (STORES[k]!.setState({}), k)),
      onScan: (scan) => usePicture.setState({ scan }),
      onPicture: (state, news) => usePicture.setState({ state, news, ...(news ? {} : { scan: null }) }),
    });
    holdLink(desk, link);
    const offs = KEYS.map((k) => STORES[k]!.subscribe(() => link.saved(k)));
    return () => {
      offs.forEach((off) => off());
      holdLink(desk, null);
      link.close();
      usePicture.setState(NO_PICTURE);
    };
  }, [desk, ready]);
}

/** The picture's end. `there`: its controls are open in another window. */
export function usePictureLink(desk: string | null, { ready, full, newest, onDesk, onEnd }: { ready: boolean; full: boolean; newest: number | null; onDesk: (there: boolean) => void; onEnd: () => void }) {
  const lead = useAirShared((s) => s.lead?.id ?? null);
  const news = useEffectEvent((): PictureNews => ({ hidden: document.hidden, width: window.innerWidth, height: window.innerHeight, full, lead, newest }));
  const told = useEffectEvent(onDesk);
  const ended = useEffectEvent(onEnd);
  useEffect(() => {
    if (!desk || !ready || typeof BroadcastChannel === "undefined") return;
    // A slider sends many changes: the last one of a moment is enough.
    const waiting = new Map<string, ReturnType<typeof setTimeout>>();
    const link = connectAirLink({
      ...shared,
      role: "picture",
      desk,
      news: () => news(),
      onDesk: (there) => told(there),
      onEnd: () => ended(),
      onSaved: (key) => {
        const saved = Object.hasOwn(STORES, key) ? STORES[key]!.persist : null;
        if (!saved || waiting.has(key)) return;
        waiting.set(
          key,
          setTimeout(() => {
            waiting.delete(key);
            void saved.rehydrate();
          }, 60),
        );
      },
    });
    holdLink(desk, link);
    const sized = () => link.tell();
    window.addEventListener("resize", sized);
    return () => {
      window.removeEventListener("resize", sized);
      waiting.forEach(clearTimeout);
      holdLink(desk, null);
      link.close();
    };
  }, [desk, ready]);
  useEffect(() => airLink()?.tell(), [lead, full, newest]);
}

const SEND_MS = 80;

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
      if (v) airLink()?.sendView(v);
      sent = performance.now();
    };
    const moved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent && performance.now() - sent > SEND_MS) send();
    };
    const rest = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) send();
    };
    const heard = (v: AirView) => {
      if (![v?.lat, v?.lon, v?.zoom].every(Number.isFinite)) return;
      map.easeTo({ center: [v.lon, v.lat], zoom: v.zoom + latest.current.out.current, duration: SEND_MS * 1.5, easing: (x) => x, essential: true });
    };
    handView = () => (useAirStore.getState().follow || useAirStore.getState().scene ? null : viewOf(latest.current));
    listeners.add(heard);
    map.on("move", moved);
    map.on("moveend", rest);
    return () => {
      handView = null;
      listeners.delete(heard);
      map.off("move", moved);
      map.off("moveend", rest);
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

/** Moves the map from the controls (not by hand), in both windows. */
export function moveMap(studio: Parameters<typeof viewOf>[0], v: AirView) {
  if (!studio.map) return;
  useAirStore.setState({ follow: false, scene: null, tour: false });
  studio.map.flyTo({ center: [v.lon, v.lat], zoom: v.zoom + studio.out.current, duration: 1400, essential: true });
  airLink()?.sendView(v);
}
