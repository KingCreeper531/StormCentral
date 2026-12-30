"use client";

import { useEffect, useId, useRef } from "react";
import { usePageHidden } from "@/hooks/use-page-hidden";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { isOwnPicture } from "@/lib/radar/own/tiles";
import { type BufferStatus, RadarLayerManager, type RadarMap } from "@/lib/radar/layer-manager";
import type { RadarFrame } from "@/lib/radar/frames";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { RELEASE_HIDDEN_MS } from "./radar-layer";

/** A picture stays while the next one loads if they're at most this far apart: any more, and it would be somewhere else. */
const KEEP_MS = 15 * 60_000;

export interface MatchedProps {
  frames: RadarFrame[];
  index: number;
  opacity: number;
  crossfadeMs: number;
  /** Data is saved: only the frame on screen loads, and the one the loop is `going` to (-1: none), which waits for it (`onWait`). */
  shownOnly?: boolean;
  going?: number;
  onWait?: RadarLoop["onWait"];
  /** After every change: the frame that shows, the one that should, and those that are in, or failed, have holes or never got a tile (true); `bare`: see BufferStatus. */
  onDrawn?: (m: RadarLayerManager, now: RadarFrame | undefined, due: RadarFrame | undefined, done: ReadonlyMap<string, boolean>, bare: BufferStatus["bare"]) => void;
}

/** One source's frames on the map, showing whichever matches the loop's current time (none: hidden). Until that one is in, the picture before it stays. */
export function MatchedFrames({ frames, index, opacity, crossfadeMs, shownOnly = false, going = -1, onWait, onDrawn }: MatchedProps) {
  const { map } = useMapContext();
  const me = useId();
  const mgr = useRef<RadarLayerManager | null>(null);
  const alone = usePageHidden(RELEASE_HIDDEN_MS) || shownOnly;
  /** The frames whose pictures are in, or failed, have holes or never got a tile (true). */
  const done = useRef(new Map<string, boolean>());
  const bare = useRef<BufferStatus["bare"]>(undefined);
  const shown = useRef<RadarFrame | null>(null);
  const draw = useRef(() => {});
  useEffect(() => {
    if (!map) return;
    // Beneath NOAA's radar: where both cover (the US–Canada border), NEXRAD wins.
    const m: RadarLayerManager = new RadarLayerManager(map as unknown as RadarMap, {
      beforeId: () => SLOTS.heat,
      onStatus: (s) => {
        done.current = new Map(m.frameList.flatMap((f, i) => (s.ready[i] || s.failed[i] ? [[f.id, s.holed[i]! || (isOwnPicture(f.tileUrl) && !s.pictured[i])]] : [])));
        bare.current = s.bare;
        draw.current();
      },
    });
    mgr.current = m;
    return () => {
      m.destroy(mapAlive(map));
      mgr.current = null;
      shown.current = null;
      done.current = new Map();
      bare.current = undefined;
    };
  }, [map]);
  useEffect(() => {
    draw.current = () => {
      const m = mgr.current;
      if (!m) return;
      const due = frames[index];
      const next = frames[going];
      const before = shown.current;
      const keep = due && before && before.id !== due.id && !done.current.has(due.id) && Math.abs(before.time - due.time) <= KEEP_MS ? before : undefined;
      const now = keep ?? due;
      // Hidden a while, only the frame on screen stays loaded (like the main loop).
      const list = alone ? [due, next].filter((f, i, all) => f !== undefined && all.indexOf(f) === i) as RadarFrame[] : frames;
      const all = keep && !list.some((f) => f.id === keep.id) ? [keep, ...list] : list;
      m.sync(all);
      m.show(now ? all.findIndex((f) => f.id === now.id) : -1);
      shown.current = now ?? null;
      onWait?.(me, !!next && !done.current.has(next.id));
      onDrawn?.(m, now, due, done.current, bare.current);
    };
    draw.current();
  }, [frames, index, going, alone, map, onWait, onDrawn, me]);
  useEffect(() => () => onWait?.(me, false), [onWait, me]);
  useEffect(() => mgr.current?.setOpacity(opacity), [opacity, map]);
  useEffect(() => mgr.current?.setCrossfade(crossfadeMs), [crossfadeMs, map]);
  return null;
}
