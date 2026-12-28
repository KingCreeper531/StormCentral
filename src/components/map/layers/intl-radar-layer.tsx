"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useIntlTimes } from "@/hooks/radar-queries";
import { usePageHidden } from "@/hooks/use-page-hidden";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useCanRecolor } from "@/hooks/use-safe-colors";
import { INTL_RADARS, intlMinutes, intlRadarsInView, matchFrames, type IntlRadar, type IntlRadarId } from "@/lib/radar/intl";
import { RadarLayerManager, type RadarMap } from "@/lib/radar/layer-manager";
import type { RadarFrame } from "@/lib/radar/frames";
import { paintedFrames } from "@/lib/radar/recolor-client";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { RELEASE_HIDDEN_MS } from "./radar-layer";

/** A picture stays while the next one loads if they're at most this far apart: any more, and it would be somewhere else. */
const KEEP_MS = 15 * 60_000;

interface MatchedProps {
  frames: RadarFrame[];
  index: number;
  opacity: number;
  crossfadeMs: number;
  /** Data is saved: only the frame on screen loads, and the one the loop is `going` to (-1: none), which waits for it (`onWait`). */
  shownOnly?: boolean;
  going?: number;
  onWait?: RadarLoop["onWait"];
}

/** One source's frames on the map, showing whichever matches the loop's current time (none: hidden). Until that one is in, the picture before it stays. */
export function MatchedFrames({ frames, index, opacity, crossfadeMs, shownOnly = false, going = -1, onWait }: MatchedProps) {
  const { map } = useMapContext();
  const me = useId();
  const mgr = useRef<RadarLayerManager | null>(null);
  const alone = usePageHidden(RELEASE_HIDDEN_MS) || shownOnly;
  /** The frames whose pictures are in, or failed. */
  const done = useRef(new Set<string>());
  const shown = useRef<RadarFrame | null>(null);
  const draw = useRef(() => {});
  useEffect(() => {
    if (!map) return;
    // Beneath NOAA's radar: where both cover (the US–Canada border), NEXRAD wins.
    const m: RadarLayerManager = new RadarLayerManager(map as unknown as RadarMap, {
      beforeId: () => SLOTS.heat,
      onStatus: (s) => {
        done.current = new Set(m.frameList.filter((_, i) => s.ready[i] || s.failed[i]).map((f) => f.id));
        draw.current();
      },
    });
    mgr.current = m;
    return () => {
      if (mapAlive(map)) m.destroy();
      mgr.current = null;
      shown.current = null;
      done.current = new Set();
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
    };
    draw.current();
  }, [frames, index, going, alone, map, onWait, me]);
  useEffect(() => () => onWait?.(me, false), [onWait, me]);
  useEffect(() => mgr.current?.setOpacity(opacity), [opacity, map]);
  useEffect(() => mgr.current?.setCrossfade(crossfadeMs), [crossfadeMs, map]);
  return null;
}

/**
 * Other countries' radar composites under the main loop, time-matched to
 * it: each loop frame shows each source's latest scan at or before that
 * time. Only sources whose coverage is in view are fetched. Without loop
 * times (the US loop failed) each source shows its own latest scan. Canada's
 * is repainted as reflectivity, in the colours of NOAA's beside it (`safe`:
 * the colour-blind safe ones).
 */
export function IntlRadarLayers({ view, loopTimes, index, opacity, crossfadeMs, safe = false, shownOnly, going = -1, onWait }: { view: [number, number, number, number] | null; loopTimes: readonly number[]; index: number; opacity: number; crossfadeMs: number; safe?: boolean } & Pick<MatchedProps, "shownOnly" | "going" | "onWait">) {
  // Re-evaluated only when the set of sources in view changes, not on every pan.
  const inViewKey = intlRadarsInView(view).map((r) => r.id).join(",");
  const sources = useMemo<IntlRadar[]>(() => (inViewKey ? inViewKey.split(",").map((id) => INTL_RADARS[id as IntlRadarId]) : []), [inViewKey]);
  const hasLoop = loopTimes.some(Number.isFinite);
  const results = useIntlTimes(
    sources.map((s) => s.id),
    intlMinutes(loopTimes),
  );
  return (
    <>
      {sources.map((s, i) => {
        const times = results[i]?.data?.times ?? [];
        const own = hasLoop ? loopTimes : times.slice(-1).map((t) => Date.parse(t));
        return <MatchedSource key={s.id} source={s} times={times} loopTimes={own} index={hasLoop ? index : 0} opacity={opacity} crossfadeMs={crossfadeMs} safe={safe} shownOnly={shownOnly} going={hasLoop ? going : -1} onWait={onWait} />;
      })}
    </>
  );
}

function MatchedSource({ source, times: listed, loopTimes, index, opacity, crossfadeMs, safe, shownOnly, going, onWait }: { source: IntlRadar; times: string[]; loopTimes: readonly number[]; index: number; opacity: number; crossfadeMs: number; safe: boolean; going: number } & Pick<MatchedProps, "shownOnly" | "onWait">) {
  // A loop that has grown asks for a longer list: until that's here, the one there was.
  const [last, setLast] = useState(listed);
  if (listed.length && listed !== last) setLast(listed);
  const times = listed.length ? listed : last;
  const matched = useMemo(() => matchFrames(source, times, loopTimes, source.stepMin * 2 + 2), [source, times, loopTimes]);
  // Reading a picture back gives noise in some browsers: painted from that, rain would stand where there is none. The map says that this radar is missing.
  const missing = !useCanRecolor() && !!source.beyondNoaa;
  const frames = useMemo(() => (missing ? [] : source.beyondNoaa ? paintedFrames(matched.frames, safe ? "safe" : "noaa") : matched.frames), [source, matched, safe, missing]);
  return <MatchedFrames frames={frames} index={missing ? -1 : (matched.index[index] ?? -1)} opacity={opacity} crossfadeMs={crossfadeMs} shownOnly={shownOnly} going={missing ? -1 : (matched.index[going] ?? -1)} onWait={onWait} />;
}
