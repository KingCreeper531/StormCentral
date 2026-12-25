"use client";

import { useEffect, useRef } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useLoopMaybe } from "./loop-context";

/** The newest scan's pictures get this long (ms) to come in before the loop goes to it all the same. */
const WAIT_MS = 1_500;

/** Whether the loop still stands where the card put it: on the newest scan, or on the one that was newest then. Nobody stepped it or played it on. */
export const standsAsPut = (l: Pick<RadarLoop, "playing" | "index" | "liveCount" | "frames">, put: string | undefined) => !l.playing && (l.index === l.liveCount - 1 || (put != null && l.frames[l.index]?.id === put));

/**
 * While a storm's or a warning's card is open the loop stands at the newest scan: played on behind it, its clock read
 * as the storm's time. It goes on when the card closes, unless somebody used the player meanwhile.
 */
export function LoopStands() {
  const loop = useLoopMaybe()?.loop;
  const now = useRef(loop);
  /** Stopped here, and still on the way to the newest scan. */
  const coming = useRef(false);
  /** Somebody played it since. Stopped again by them, it stays so. */
  const played = useRef(false);
  /** It has stood still since the card stopped it: from then on a playing loop is somebody's doing. */
  const held = useRef(false);
  const stopped = useRef(false);
  useEffect(() => {
    now.current = loop;
    if (held.current && loop?.playing) played.current = true;
    if (stopped.current && loop && !loop.playing) held.current = true;
    const newest = (loop?.liveCount ?? 0) - 1;
    if (!coming.current || !loop || loop.playing || !loop.ready[newest]) return;
    if (loop.index === newest) coming.current = false;
    else loop.setIndex(newest);
  });
  const has = !!loop?.liveCount;
  useEffect(() => {
    if (!has || !now.current?.playing) return;
    now.current.pause();
    coming.current = stopped.current = true;
    let put: string | undefined;
    const timer = setTimeout(() => {
      const l = now.current;
      if (!l || l.playing) return void (coming.current = false);
      if (coming.current) l.setIndex(l.liveCount - 1);
      coming.current = false;
      put = l.frames[l.liveCount - 1]?.id;
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      const l = now.current;
      if (l && !l.playing && (coming.current || standsAsPut(l, put)) && !played.current) l.play();
      stopped.current = held.current = played.current = false;
      coming.current = false;
    };
  }, [has]);
  return null;
}
