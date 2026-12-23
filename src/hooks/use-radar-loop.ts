"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hrrrFrames } from "@/lib/radar/hrrr";
import { frameBudget, framesFromScans, iemSiteId, mayNameScans, MOSAIC_SITE, mosaicOffsetFrames, type RadarFrame } from "@/lib/radar/frames";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { crossfadeFor, frameDelayMs, indexAfterUpdate, nextPlayableIndex, stepIndex, type LoopFrames, type Speed } from "@/lib/radar/playback";
import { useNowcast, type NowcastMap } from "./use-nowcast";
import { useNoaaTimes, useRadarScans } from "./queries";
import { useOnline } from "./use-online";
import { noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";

export type RadarSource = "noaa" | "iem";

export interface RadarLoopOptions {
  /** ICAO (KTLX) for single-site, or null for the national mosaic. */
  site: string | null;
  product: string;
  frameCount: number;
  speed: Speed;
  crossfade: boolean;
  autoplay?: boolean;
  /** Append this many hours of HRRR model forecast (national mosaic only). */
  futureHours?: number;
  /** Future radar: the newest scan extrapolated an hour ahead over this map's view (reflectivity only). */
  nowcast?: { map: NowcastMap | null; enabled: boolean };
  /** Spread the loop's frames over this many minutes of history (0: the latest scans). */
  historyMinutes?: number;
  /** Look back at the archive: the loop ends at this past time (epoch ms). IEM's tiles only, no forecast. */
  archiveEnd?: number | null;
}

export interface RadarLoop {
  /** What the time bar and the captions may name: empty while there's no radar picture behind the times. */
  frames: RadarFrame[];
  index: number;
  /** The same loop for the map to draw, also when nothing of it has loaded (yet). */
  drawn: { frames: RadarFrame[]; index: number };
  /** Why there are no frames, when they can't be loaded. */
  unavailable: "offline" | "failed" | null;
  playing: boolean;
  ready: boolean[];
  buffered: number;
  crossfadeMs: number;
  isLoading: boolean;
  error: unknown;
  usingFallback: boolean;
  /** Where the scans come from: NOAA (MRMS / super-res NEXRAD) or IEM tiles. */
  source: RadarSource;
  /** "MRMS" or "KTLX SR" while NOAA is the source. */
  sourceLabel: string | null;
  /** The Level III code IEM's frames show (the archive's mosaic is N0R before about 2010). */
  product: string;
  /** Frames before this index are observed scans; the rest are future radar, then model forecast. */
  liveCount: number;
  setIndex: (i: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  step: (delta: number) => void;
  onStatus: (s: BufferStatus) => void;
}

/**
 * Failed, or has only ever failed: a new try clears `isError` while it runs,
 * and the radar standing in for this source shouldn't blink out each time.
 */
const onlyFailed = (q: { isError: boolean; data?: unknown; errorUpdateCount: number }) => q.isError || (!q.data && q.errorUpdateCount > 0);

/** Scans first, then what's forecast. */
const keysOf = (frames: readonly RadarFrame[]): LoopFrames => ({ keys: frames.map((f) => f.id), live: frames.filter((f) => !f.forecast).length });

const NO_FRAMES: RadarFrame[] = [];
const NOT_READY: boolean[] = [];

/**
 * Drives a radar loop: scan index → immutable frames → playback clock.
 * The clock only advances onto frames whose tiles are buffered, so the
 * viewer never sees a half-loaded frame.
 */
export function useRadarLoop({ site, product, frameCount, speed, crossfade, autoplay = true, futureHours = 0, historyMinutes = 0, nowcast, archiveEnd = null }: RadarLoopOptions): RadarLoop {
  const archived = archiveEnd != null;
  const online = useOnline();
  const isMosaic = site === null;
  const iemSite = isMosaic ? MOSAIC_SITE : iemSiteId(site);
  const iemProduct = isMosaic ? "N0Q" : product;
  const budget = useMemo(
    () => frameBudget(typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined),
    [],
  );
  const count = Math.min(frameCount, budget);
  // A loop reaches back 6 minutes a frame (loopTimes); some to spare for scans that are further apart.
  const minutes = Math.min(240, historyMinutes > 0 ? historyMinutes + 10 : count * 6 + 15);

  // Preferred source: NOAA itself (MRMS mosaic, super-res NEXRAD; lib/radar/noaa).
  // IEM's tiles cover everything else, and stand in whenever NOAA can't be reached;
  // they're also the only ones with an archive.
  const noaaLayer = useMemo(() => (archived ? null : noaaLayerFor(site, product)), [archived, site, product]);
  const [noaaOk, setNoaaOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!noaaLayer) return;
    let alive = true;
    void noaaTilesUsable().then((ok) => alive && setNoaaOk(ok));
    return () => {
      alive = false;
    };
  }, [noaaLayer]);
  // Asked for while the check is still under way: the first scan needs both.
  const noaaTimes = useNoaaTimes(noaaLayer, minutes, noaaOk !== false);
  const noaaList = noaaTimes.data?.times;
  const noaaFailed = noaaOk === false || onlyFailed(noaaTimes) || (noaaTimes.isSuccess && !noaaList?.length);
  const useIem = !noaaLayer || noaaFailed;
  const noaaPending = !useIem && (!noaaOk || !noaaList?.length);
  const spanMs = (historyMinutes > 0 ? historyMinutes : count * (isMosaic ? 5 : 6)) * 60_000;

  const scans = useRadarScans(useIem ? iemSite : null, iemProduct, minutes, archiveEnd);
  const scanList = useIem ? scans.data?.scans : undefined;
  // The rolling offset layers only ever show the last hour.
  const usingFallback = !archived && isMosaic && useIem && (onlyFailed(scans) || (scans.isSuccess && !scanList?.length));
  // Those layers roll forward every 5 minutes, and their times with them.
  const [rolled, setRolled] = useState(0);
  useEffect(() => {
    if (!usingFallback) return;
    const id = setInterval(() => setRolled(Math.floor(Date.now() / 300_000)), 20_000);
    return () => {
      clearInterval(id);
      setRolled(0);
    };
  }, [usingFallback]);
  const live = useMemo(() => {
    // The check also settles which pictures to ask for, so there are no frames before it.
    if (!useIem && noaaOk && noaaLayer && noaaList?.length) return noaaFrames(noaaLayer, noaaList, count, spanMs);
    // The feed may answer with a related code (N0U for N0G) when the preferred one has no scans.
    if (scanList?.length) return framesFromScans(scanList, iemSite, scans.data?.product ?? iemProduct, count, historyMinutes * 60_000);
    // Rolling-offset mosaic needs no index — a fallback for as long as there's a connection.
    if (usingFallback && online) return mosaicOffsetFrames(rolled ? new Date(rolled * 300_000) : new Date(), Math.min(count, 12));
    return [];
  }, [useIem, noaaOk, noaaLayer, noaaList, spanMs, scanList, iemSite, iemProduct, count, usingFallback, online, rolled, scans.data?.product, historyMinutes]);
  const source: RadarSource = !useIem && live.length ? "noaa" : "iem";
  // Future frames follow the newest scan (which stands in for "now"); each new scan rebuilds them.
  const lastLive = live.at(-1)?.time ?? 0;
  const extrapolated = useNowcast(live, nowcast?.map ?? null, !!nowcast?.enabled && !archived);
  // The previous set stays up while a new scan's is computed: only what's still ahead of the newest scan.
  const ahead = useMemo(() => extrapolated.filter((f) => f.time > lastLive), [extrapolated, lastLive]);
  // The model forecast picks up where future radar ends.
  const lastAhead = ahead.at(-1)?.time ?? lastLive;
  const future = useMemo(
    () => (isMosaic && !archived && futureHours > 0 && lastLive ? hrrrFrames(lastAhead, lastLive, futureHours) : []),
    [isMosaic, archived, futureHours, lastLive, lastAhead],
  );
  const frames = useMemo(() => (ahead.length || future.length ? [...live, ...ahead, ...future] : live), [live, ahead, future]);
  const liveCount = live.length;

  const [playing, setPlaying] = useState(autoplay);
  const [ready, setReady] = useState<boolean[]>([]);
  const [pictures, setPictures] = useState<boolean | null>(null);

  // Which frame shows, and in which list. A new list is settled while rendering (as React recommends for
  // adjusting state): after it, the map would get the new list with the old place in it for a moment,
  // show another scan and ask for its pictures, on opening those of the oldest one.
  const [place, setPlace] = useState<{ frames: readonly RadarFrame[]; index: number }>({ frames: NO_FRAMES, index: 0 });
  let index = place.index;
  if (place.frames !== frames) {
    index = indexAfterUpdate(keysOf(place.frames), place.index, keysOf(frames), playing);
    setPlace({ frames, index });
  }
  const indexRef = useRef(index);
  const readyRef = useRef(ready);
  const framesRef = useRef(frames);
  useEffect(() => {
    framesRef.current = frames;
    indexRef.current = index;
  }, [frames, index]);

  const setIndex = useCallback((i: number) => {
    indexRef.current = i;
    setPlace((p) => ({ ...p, index: i }));
  }, []);

  const onStatus = useCallback((s: BufferStatus) => {
    readyRef.current = s.ready;
    setReady(s.ready);
    setPictures(s.pictures);
  }, []);

  // Playback clock (setTimeout chain: exact per-frame delays incl. last-frame dwell).
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      // Hidden (a background tab, the desktop app in the tray): hold the frame, nobody's watching.
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, 1000);
        return;
      }
      const cur = indexRef.current;
      const next = nextPlayableIndex(cur, readyRef.current);
      if (next !== cur) setIndex(next);
      timer = setTimeout(tick, frameDelayMs(next, framesRef.current.length, speed));
    };
    timer = setTimeout(tick, frameDelayMs(indexRef.current, frames.length, speed));
    return () => clearTimeout(timer);
  }, [playing, speed, frames.length, setIndex]);

  const step = useCallback(
    (delta: number) => {
      setPlaying(false);
      setIndex(stepIndex(indexRef.current, delta, framesRef.current.length));
    },
    [setIndex],
  );

  const drawn = useMemo(() => ({ frames, index: Math.min(index, Math.max(0, frames.length - 1)) }), [frames, index]);
  const named = mayNameScans({ pictures, approximate: usingFallback, online });
  const shown = named ? frames : NO_FRAMES;
  // The clock's times wait for the first picture; with a connection it's either on its way or it fails.
  const isLoading = online && (noaaPending || (useIem && scans.isLoading) || (!named && pictures == null && !ready.some(Boolean) && frames.length > 0));
  const unavailable = shown.length || isLoading ? null : !online ? "offline" : frames.length ? "failed" : null;

  return {
    frames: shown,
    index: named ? drawn.index : 0,
    drawn,
    unavailable,
    playing: playing && !unavailable,
    ready: named ? ready : NOT_READY,
    buffered: named ? ready.filter(Boolean).length : 0,
    crossfadeMs: crossfadeFor(speed, crossfade),
    isLoading,
    error: usingFallback || !useIem ? null : scans.error,
    usingFallback,
    source,
    sourceLabel: source === "noaa" && noaaLayer ? noaaLayer.label : null,
    product: scans.data?.product ?? iemProduct,
    liveCount: named ? liveCount : 0,
    setIndex: (i) => {
      setPlaying(false);
      setIndex(i);
    },
    toggle: () => setPlaying((p) => !p),
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    step,
    onStatus,
  };
}
