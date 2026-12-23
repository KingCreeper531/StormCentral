"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { nextScene } from "@/lib/broadcast/scenes";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore, type BroadcastScene } from "@/store/broadcast-store";
import { PICTURE, useScenePictures } from "@/store/scene-pictures-store";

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
    map.flyTo({ center: [s.lon, s.lat], zoom: s.zoom + out, duration: first || reducedMotion() ? 0 : 2500, essential: true });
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
