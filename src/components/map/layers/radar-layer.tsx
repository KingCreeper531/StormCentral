"use client";

import { useEffect, useRef } from "react";
import { useFirstAnswerComing } from "@/hooks/use-first-answer";
import { usePageHidden } from "@/hooks/use-page-hidden";
import { weakLine } from "@/lib/weak-line";
import type { RadarFrame } from "@/lib/radar/frames";
import { TILE_FADE_MS } from "@/lib/map/opening-picture";
import { JOINED_LAYER } from "@/lib/radar/joined-basics";
import { grayRadar, RadarLayerManager, type BufferStatus, type RadarMap } from "@/lib/radar/layer-manager";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

interface Props {
  frames: readonly RadarFrame[];
  index: number;
  opacity: number;
  crisp: boolean;
  crossfadeMs: number;
  onStatus: (s: BufferStatus) => void;
  /** Data is saved: the older scans aren't loaded yet. */
  newestOnly?: boolean;
  /** The frame the loop goes to once it's in, or -1. */
  going?: number;
  /** Too old for the colors of now: this and all other radar on the map loses them. */
  gray?: boolean;
}

/** Hidden this long, the loop lets go of every frame but the one on screen. */
export const RELEASE_HIDDEN_MS = 20_000;

/**
 * Declarative wrapper around RadarLayerManager (see lib/radar/layer-manager.ts).
 *
 * Each frame of the loop holds its own tiles on the GPU, so a loop sitting in a
 * hidden window (a background tab, the desktop app in the tray) would keep
 * hundreds of megabytes it isn't showing. After RELEASE_HIDDEN_MS hidden it
 * keeps only the frame on screen; shown again, the loop buffers back up (from
 * the service worker's tile cache, so it's quick).
 */
export function RadarLayer({ frames, index, opacity, crisp, crossfadeMs, onStatus, newestOnly = false, going = -1, gray = false }: Props) {
  const { map } = useMapContext();
  const mgr = useRef<RadarLayerManager | null>(null);
  const hidden = usePageHidden(RELEASE_HIDDEN_MS);
  const statusCb = useRef(onStatus);
  useEffect(() => {
    statusCb.current = onStatus;
  });

  useEffect(() => {
    if (!map) return;
    const m = new RadarLayerManager(map as unknown as RadarMap, {
      // Our own radar map lies over these pictures while it's on.
      beforeId: () => (map.getLayer(JOINED_LAYER) ? JOINED_LAYER : SLOTS.radar),
      attribution: 'NEXRAD via <a href="https://mesonet.agron.iastate.edu/">Iowa Environmental Mesonet</a>',
      tileFadeMs: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : TILE_FADE_MS,
      onStatus: (s) => statusCb.current(s),
      weak: weakLine,
      views: true,
    });
    mgr.current = m;
    const back = () => m.retry();
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("online", back);
      if (mapAlive(map)) m.destroy();
      mgr.current = null;
    };
  }, [map]);

  // The first time the country's warnings are on their way (hooks/queries: useHazards), a slow line is theirs.
  const waiting = useFirstAnswerComing(["hazards", "nws"]);
  useEffect(() => mgr.current?.setWaiting(waiting), [waiting, map]);

  useEffect(() => {
    if (!map) return;
    grayRadar(map as unknown as RadarMap, gray);
  }, [gray, map]);

  // Before the frames come in (below).
  const goingTo = frames[going]?.id;
  useEffect(() => mgr.current?.setNewestOnly(newestOnly, goingTo), [newestOnly, goingTo, map]);

  useEffect(() => {
    const m = mgr.current;
    if (!m) return;
    const current = frames[index];
    if (hidden && current) {
      m.sync([current]);
      m.show(0);
      return;
    }
    m.sync(frames);
    m.show(index);
  }, [frames, index, hidden, map]);

  useEffect(() => mgr.current?.setOpacity(opacity), [opacity]);
  useEffect(() => mgr.current?.setCrisp(crisp), [crisp]);
  useEffect(() => mgr.current?.setCrossfade(crossfadeMs), [crossfadeMs]);

  return null;
}
