"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useRef, useState, type RefObject } from "react";
import { nextScene } from "@/lib/broadcast/scenes";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore, type BroadcastScene } from "@/store/broadcast-store";
import { PICTURE, useScenePictures } from "@/store/scene-pictures-store";
import { mapAlive } from "../map/map-context";
import { fly } from "./air-flight";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A scene's small picture is made again when it was on screen this long after the last one. */
const PICTURE_MS = 60_000;

/** The next or previous scene on air. */
export function stepScene(by: 1 | -1) {
  const air = useAirStore.getState();
  const id = nextScene(useBroadcastStore.getState().scenes.map((s) => s.id), air.scene, by);
  if (id) air.goScene(id);
}

/** The scenes take turns, from the next one on; or they stop. */
export function toggleTour() {
  const air = useAirStore.getState();
  if (!air.tour && !useBroadcastStore.getState().scenes.length) return;
  air.setTour(!air.tour);
  if (!air.tour) stepScene(1);
}

/** The middle of the map as it is now, as a small picture. A map's canvas can only be read while it draws. */
export function pictureOf(map: MlMap, done: (url: string) => void) {
  map.once("render", () => {
    const from = map.getCanvas();
    const to = document.createElement("canvas");
    to.width = PICTURE.w;
    to.height = PICTURE.h;
    const k = Math.min(from.width / PICTURE.w, from.height / PICTURE.h);
    const [w, h] = [PICTURE.w * k, PICTURE.h * k];
    const ctx = to.getContext("2d");
    if (!ctx || !w) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, PICTURE.w, PICTURE.h);
    const url = to.toDataURL("image/webp", 0.75);
    // Safari has no WebP here and hands back a PNG.
    done(url.startsWith("data:image/webp") ? url : to.toDataURL("image/jpeg", 0.75));
  });
  map.triggerRepaint();
}

/**
 * Brings the map to the scene on air, whichever window it was picked in, runs
 * the tour, and keeps a small picture of each scene for its button. Moving
 * the map by hand leaves the scene. Returns the scene on air.
 */
export function useSceneFlight({ map, out, tours, pictures }: { map: MlMap | null; out: number; tours: boolean; pictures: boolean }): BroadcastScene | null {
  const scenes = useBroadcastStore((s) => s.scenes);
  const seconds = useBroadcastStore((s) => s.tourSeconds);
  const id = useAirStore((s) => s.scene);
  const turn = useAirStore((s) => s.sceneTurn);
  const tour = useAirStore((s) => s.tour);
  const scene = scenes.find((s) => s.id === id) ?? null;

  const latest = useRef({ scene, out });
  useEffect(() => {
    latest.current = { scene, out };
  });
  /** A map that's new here goes straight to it. */
  const flown = useRef<MlMap | null>(null);
  useEffect(() => {
    const { scene: s, out } = latest.current;
    if (!map || !id || !s) return;
    const first = flown.current !== map;
    flown.current = map;
    fly(map, "flyTo", { center: [s.lon, s.lat], zoom: s.zoom + out, duration: first || reducedMotion() ? 0 : 2500, essential: true });
  }, [map, id, turn]);
  useEffect(() => {
    if (map) flown.current = map;
  }, [map]);

  useEffect(() => {
    if (!tour || !tours || !scenes.length) return;
    const timer = setInterval(() => stepScene(1), seconds * 1000);
    return () => clearInterval(timer);
  }, [tour, tours, scenes.length, seconds]);

  // A scene that was deleted can't stay on air, and a tour needs one.
  const gone = !!id && !scene;
  useEffect(() => {
    if (gone) useAirStore.setState((s) => ({ scene: null, tour: s.tour && scenes.length > 0 }));
  }, [gone, scenes.length]);

  useEffect(() => {
    if (!map) return;
    const byHand = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) useAirStore.getState().leaveScene();
    };
    map.on("dragstart", byHand);
    return () => {
      map.off("dragstart", byHand);
    };
  }, [map]);

  useEffect(() => {
    if (!map || !id || !pictures) return;
    const old = useScenePictures.getState().pictures[id];
    if (old && Date.now() - old.at < PICTURE_MS) return;
    // Once it has arrived and its radar is there.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rest = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (useAirStore.getState().scene !== id || map.isMoving()) return;
        pictureOf(map, (url) => useScenePictures.getState().setPicture(id, url, useBroadcastStore.getState().scenes));
        map.off("moveend", rest);
      }, 1500);
    };
    map.on("moveend", rest);
    if (!map.isMoving()) rest();
    return () => {
      clearTimeout(timer);
      map.off("moveend", rest);
    };
  }, [map, id, turn, pictures]);

  return scene;
}

/** How long a scene's map and radar may take to load for its small picture, and how often it's tried. */
const LOAD_MS = 9000;
const TRIES = 3;
/** The radar comes in a moment after its tiles are there. */
const FADE_MS = 700;

/**
 * Small pictures of the scenes that have none yet: saved on another device or
 * before there were any. `on`: nobody sees this map, it isn't on air and its
 * radar is there, so it can go there and back.
 */
export function useMissingPictures({ map, out, on }: { map: MlMap | null; out: RefObject<number>; on: boolean }) {
  const scenes = useBroadcastStore((s) => s.scenes);
  const pictures = useScenePictures((s) => s.pictures);
  const [tries, setTries] = useState<Readonly<Record<string, number>>>({});
  const next = on ? scenes.find((s) => !pictures[s.id] && (tries[s.id] ?? 0) < TRIES) : undefined;
  const turn = next && `${next.id} ${tries[next.id] ?? 0}`;
  /** Where the map was before the first one. */
  const home = useRef<{ center: [number, number]; zoom: number } | null>(null);
  useEffect(() => {
    if (!map || !next) return;
    const c = map.getCenter();
    home.current ??= { center: [c.lng, c.lat], zoom: map.getZoom() };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const shoot = () => {
      if (done || !mapAlive(map)) return;
      done = true;
      pictureOf(map, (url) => {
        // Taken away meanwhile (someone went on to Run): that's not this scene.
        const c = map.getCenter();
        const there = Math.abs(map.getZoom() - next.zoom - out.current) < 0.05 && Math.abs(c.lat - next.lat) + Math.abs(c.lng - next.lon) < 0.02;
        if (there) useScenePictures.getState().setPicture(next.id, url, useBroadcastStore.getState().scenes);
        setTries((t) => ({ ...t, [next.id]: (t[next.id] ?? 0) + 1 }));
      });
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(shoot, FADE_MS);
    };
    map.jumpTo({ center: [next.lon, next.lat], zoom: next.zoom + out.current });
    // Not at once: the tiles of the new view have to be asked for first.
    timer = setTimeout(() => mapAlive(map) && (map.areTilesLoaded() ? soon() : map.once("idle", soon)), 900);
    const late = setTimeout(shoot, LOAD_MS);
    return () => {
      done = true;
      clearTimeout(timer);
      clearTimeout(late);
      map.off("idle", soon);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- renaming a scene mustn't start over
  }, [map, turn, out]);
  useEffect(() => {
    if (next || !map || !home.current) return;
    map.jumpTo(home.current);
    home.current = null;
  }, [next, map]);
}
