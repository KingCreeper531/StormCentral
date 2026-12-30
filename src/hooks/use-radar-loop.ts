"use client";

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { hrrrInit } from "@/lib/radar/hrrr-when";
import { deviceFrameBudget, framesFromScans, iemSiteId, listMinutes, mayNameScans, MOSAIC_SITE, mosaicOffsetFrames, withScanOnScreen, type RadarFrame } from "@/lib/radar/frames";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { crossfadeFor, frameDelayMs, framesTo, LEFT_MS, LOOK_AGAIN_MS, newestIsIn, nextIndexTo, nextPlayableIndex, placeAfterUpdate, placeOffPicture, playableUntil, stepIndex, type LoopFrames, type LoopPlace, type PlaysTo, type Speed } from "@/lib/radar/playback";
import { useNowcast, viewOf, type NowcastBeside, type NowcastMap } from "./use-nowcast";
import { useBeside, useMosaicAreas, type BesideFrames, type MosaicMap } from "./use-mosaic-areas";
import { useIntlTimes, useNoaaTimes, useRadarScans, useHrrrRun } from "./radar-queries";
import { leaving, PageMode } from "./poll-as";
import { useLasting } from "./use-lasting";
import { useNow } from "./use-now";
import { useOnline } from "./use-online";
import { SEES_KM, type MosaicAreaId } from "@/lib/radar/areas";
import { RADAR_SITES } from "@/lib/radar/site-utils";
import { INTL_RADARS, intlFrame, intlMinutes, type MapRadarId } from "@/lib/radar/intl";
import { OLD_MIN } from "@/lib/radar/nowcast-view";
import type { Eye, NowcastGap } from "@/lib/radar/nowcast-view";
import type { Translator } from "@/lib/i18n/core";
import { useCanDraw } from "@/lib/map/can-draw";
import { trueNow, trueTime } from "@/lib/feeds/true-time";
import { comesSmall, NOAA_KEEPS_MIN, noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";
import { weakLine } from "@/lib/weak-line";
import { NOWCAST_LEADS } from "@/lib/radar/nowcast-view";

export type RadarSource = "noaa" | "iem";

export interface RadarLoopOptions {
  /** ICAO (KTLX) for single-site, or null for the national mosaic. */
  site: string | null;
  product: string;
  frameCount: number;
  speed: Speed;
  crossfade: boolean;
  autoplay?: boolean;
  /** National mosaic: where the map looks, which decides between NOAA's areas (lib/radar/areas). Left out: the lower 48. */
  over?: MosaicMap;
  /** Append this many hours of HRRR model forecast (national mosaic only). */
  futureHours?: number;
  /** Future radar: the newest scan extrapolated an hour ahead over this map's view (reflectivity only). */
  nowcast?: { map: NowcastMap | null; enabled: boolean; /** Scans it mustn't be made from (their times): they show the ground. */ leaveOut?: ReadonlySet<number> };
  /** Spread the loop's frames over this many minutes of history (0: the latest scans). */
  historyMinutes?: number;
  /** Look back at the archive: the loop ends at this past time (epoch ms). IEM's tiles only, no forecast. */
  archiveEnd?: number | null;
  /** Others are watching (on air): a loop that's paused doesn't go on to a newer scan by itself. */
  stays?: boolean;
  /** Playing, the loop goes only so far and starts over. Left out: through all of its frames. */
  playsTo?: PlaysTo | null;
  /** Data is saved: the loop stands on the newest scan, and the older ones load once somebody presses Play. */
  saves?: boolean;
}

export interface RadarLoop {
  /** What the time bar and the captions may name: empty while there's no radar picture behind the times. */
  frames: RadarFrame[];
  index: number;
  /** The same loop for the map to draw, also when nothing of it has loaded (yet). */
  drawn: { frames: RadarFrame[]; index: number };
  /** There's no connection, or nobody answers: these are the last scans there were. */
  offline: boolean;
  /**
   * The last scans there were, with `offline` or while nothing newer has come yet: when the newest one with pictures was
   * made, whether it's too old for the colors of now (`gray`), or to be shown at all (`gone`), and that in words
   * (lib/radar/last-loop). Null for a loop of now.
   */
  old: { at: number; look: "color" | "gray" | "gone"; words: (now: number, t: Translator) => string } | null;
  /** The line is weak, and no picture is in yet: whatever else is to be loaded can wait. */
  busy: boolean;
  /** Why there are no frames: they can't be loaded, no radar sees anything of the map, or the archive has only the lower 48. */
  unavailable: "offline" | "failed" | "nowhere" | "no-archive" | /* whether a radar sees it couldn't be learned */ "unknown" | null;
  /** The mosaic's area; null for a single radar, and where there's none. */
  area: MosaicAreaId | null;
  /** The loop only gives other countries' radar on the map its times: no NOAA radar sees any of it. */
  foreign: boolean;
  /** And they come in colours of their own, which our scale doesn't tell. Canada's are repainted in NOAA's. */
  ownColors: boolean;
  /** Whose radar it is, by name, where our own server makes the pictures: they have times of their own, which the note on the map says (own-radar-note.tsx). */
  own?: string;
  /** Canada's radars are in the picture too. */
  canada: boolean;
  /** Part of the map has Canada's own radar, past the edge of NOAA's picture. */
  pastNoaa: boolean;
  /** Other areas on the map, to draw under the loop, and those whose scans can't be had. */
  beside: BesideFrames[];
  missing: MosaicAreaId[];
  /** Why there's no estimate of the next hour, where one was asked for; null while there is, or it's being worked out. */
  gap: NowcastGap | null;
  /** Why the model's hours, asked for, have no frames: its run is being looked for, or IEM has none right now. */
  noModel: "coming" | "missing" | null;
  /** The radars on the map that the estimate leaves out: NOAA's other areas and other countries. */
  without: readonly string[];
  playing: boolean;
  /** The older scans aren't loaded: data is saved, and nobody has pressed Play. */
  newestOnly: boolean;
  /** With `newestOnly`: the frame somebody has stepped to, while its pictures load; else -1. The one before stays on the map, and in the bar with its own time. */
  going: number;
  /** The frame it's going to, or else the one in view, when nothing but errors came for it: an empty map there isn't a dry one. It's asked for again with the next scan. */
  lost: RadarFrame | undefined;
  /** A frame with an empty square in view where its picture didn't come: the one on the map, or any while the loop plays, so that it's said without a break. */
  bare: RadarFrame | undefined;
  /** The rest of it is there, or while the loop plays any picture. */
  part: boolean;
  /** All of those, by id. */
  holes: BufferStatus["bare"];
  /** Another layer at the loop's times loads something for the frame it is going to: the loop goes there once all of it is in. */
  onWait: (layer: string, waits: boolean) => void;
  ready: boolean[];
  buffered: number;
  crossfadeMs: number;
  isLoading: boolean;
  error: unknown;
  usingFallback: boolean;
  /** Where the scans come from: NOAA (MRMS / super-res NEXRAD) or IEM tiles. */
  source: RadarSource;
  /** "MRMS" or "KTLX SR" while NOAA is the source of the pictures. */
  sourceLabel: string | null;
  /** The Level III code IEM's frames show (the archive's mosaic is N0R before about 2010). */
  product: string;
  /** Frames before this index are observed scans; the rest are future radar, then model forecast. */
  liveCount: number;
  /** Future radar's first frames are being worked out: the time bar keeps their place. */
  estimateComing: boolean;
  setIndex: (i: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  step: (delta: number) => void;
  onStatus: (s: BufferStatus) => void;
  /** Keeps a playing loop on its scan until it's let go: a picture of that scan stands over the map. */
  hold: (on: boolean) => void;
  /** The map keeps its radar back, and its time isn't named: the picture that stands over it hasn't got it yet. */
  veiled: boolean;
  veil: (on: boolean) => void;
}

/** The code for a loop without a connection. */
const lastLoop = () => import("@/lib/radar/last-loop");

/** Nothing answers for this long after opening: then the last loop is shown until something does. */
const KEPT_AFTER_MS = 3_000;
/** A list that can't be renewed stands while its newest scan is younger than this. A radar's own scans come up to ten minutes apart. */
const LATELY_MS = 15 * 60_000;

/**
 * Failed, or has only ever failed: a new try clears `isError` while it runs,
 * and the radar standing in for this source shouldn't blink out each time.
 */
const onlyFailed = (q: { isError: boolean; data?: unknown; errorUpdateCount: number }) => q.isError || (!q.data && q.errorUpdateCount > 0);

/** Scans first, then what's forecast. */
const keysOf = (frames: readonly RadarFrame[]): LoopFrames => ({ keys: frames.map((f) => f.id), live: frames.filter((f) => !f.forecast).length });

const NO_FRAMES: RadarFrame[] = [];
const NOT_READY: boolean[] = [];
const NO_COUNTRY: readonly MapRadarId[] = [];
/** Of other countries' radar, the estimate has Canada's: only its pictures were measured. */
const ESTIMATED_ABROAD: readonly MapRadarId[] = ["eccc"];

interface Place extends LoopPlace {
  /** The list of frames it was settled for, and that list with the scan on screen in it (`withScanOnScreen`). */
  list: RadarFrame[];
  frames: RadarFrame[];
}

/**
 * Drives a radar loop: scan index → immutable frames → playback clock.
 * The clock only advances onto frames whose tiles are buffered, so the
 * viewer never sees a half-loaded frame.
 */
export function useRadarLoop({ site, product, frameCount, speed, crossfade, autoplay = true, over, futureHours = 0, historyMinutes = 0, nowcast, archiveEnd = null, stays = false, playsTo = null, saves = false }: RadarLoopOptions): RadarLoop {
  const archived = archiveEnd != null;
  const online = useOnline();
  const isMosaic = site === null;
  const areas = useMosaicAreas(isMosaic ? over : undefined);
  const nowhere = isMosaic && !areas.area;
  // IEM's mosaics (the stand-in, the archive) and the HRRR model are of the lower 48 only.
  const lower48 = !isMosaic || areas.lower48;
  const noArchive = archived && !lower48 && !nowhere;
  const iemSite = isMosaic ? MOSAIC_SITE : iemSiteId(site);
  const iemProduct = isMosaic ? "N0Q" : product;
  const budget = useMemo(() => deviceFrameBudget(), []);
  const count = Math.min(frameCount, budget);
  const minutes = listMinutes(count, historyMinutes);

  // Preferred source: NOAA itself (MRMS mosaic, super-res NEXRAD; lib/radar/noaa).
  // IEM's tiles cover everything else, and stand in whenever NOAA can't be reached;
  // they're also the only ones with an archive.
  const noaaLayer = useMemo(() => (archived || nowhere ? null : noaaLayerFor(site, product, areas.area ?? undefined)), [archived, nowhere, site, product, areas.area]);
  const [noaaOk, setNoaaOk] = useState<boolean | null>(null);
  /** Neither NOAA nor IEM can be reached; null while nobody has looked. */
  const [nobody, setNobody] = useState<boolean | null>(null);
  // Asked for while the check is still under way: the first scan needs both.
  const noaaTimes = useNoaaTimes(noaaLayer, minutes, true);
  const listed = noaaTimes.data?.times;
  const now = useNow();
  const unlisted = onlyFailed(noaaTimes);
  // Our server gives the list, NOAA the pictures: while only the server is gone, the scans we know of are still there.
  const lately = !!listed?.length && now - Date.parse(listed.at(-1)!) < LATELY_MS;
  // NOAA lists about two hours of scans: a longer loop comes from IEM, as long as that answers.
  const longLoop = !!noaaLayer && lower48 && historyMinutes > NOAA_KEEPS_MIN;
  const noaaBad = noaaOk === false || (unlisted && !lately) || (noaaTimes.isSuccess && !listed?.length);
  const scans = useRadarScans(lower48 && (!noaaLayer || noaaBad || longLoop) ? iemSite : null, iemProduct, minutes, archiveEnd);
  const scansFailed = onlyFailed(scans);
  const [last, setLast] = useState<Awaited<ReturnType<typeof lastLoop>> | null>(null);
  const failing = !archived && (noaaLayer ? unlisted : scansFailed);
  const { errorUpdatedAt, dataUpdatedAt } = noaaLayer ? noaaTimes : scans;
  // A list that fails may be our server's fault: NOAA and IEM are looked for as well then, with each try. And NOAA again
  // with each list that comes, if it couldn't be reached.
  const lookedWith = failing ? errorUpdatedAt : noaaOk === false ? dataUpdatedAt : 0;
  useEffect(() => {
    if (!noaaLayer && !failing) return;
    let alive = true;
    void Promise.all([noaaTilesUsable(failing), failing && lastLoop().then((m) => m.iemThere(), () => false)]).then(([noaa, iem]) => {
      if (!alive) return;
      const none = failing && !noaa && !iem;
      setNobody(failing ? none : null);
      // No line at all says nothing of NOAA: what was known of it holds, and the loop goes on as it was once there's one again.
      if (!none) setNoaaOk(noaa);
    });
    return () => {
      alive = false;
    };
  }, [noaaLayer, online, failing, lookedWith]);
  // A phone in a dead zone mostly says that it has a connection: when none of three places answers it has none.
  const gone = !archived && (!online || (failing && !!nobody));
  const silent = useLasting(!archived && !listed && !scans.data, KEPT_AFTER_MS);
  // Opened without a connection, or while nothing has come yet: the last loop there was. The service worker has its pictures.
  const onLast = gone || (silent && !(failing && nobody === false));
  // Also once there's a list: by the time that it's needed it can't be had any more.
  const wantsLast = !archived && (onLast || !!listed || !!scans.data);
  useEffect(() => {
    if (!last && wantsLast) void lastLoop().then((m) => (m.takeKeptClock(), setLast(m)), () => {});
  }, [last, wantsLast, online]);
  const noaaId = noaaLayer?.layer;
  const iemId = `${iemSite}-${iemProduct}`;
  const kept = useMemo(() => (onLast && !listed && !scans.data ? last?.keptLoop([noaaId, iemId]) : undefined), [last, onLast, listed, scans.data, noaaId, iemId]);
  const noaaList = listed ?? (kept?.layer === noaaId ? kept?.times : undefined);
  // Only the scans there were: an estimate or a model run counted from an old scan would be no forecast any more.
  const scansOnly = !!kept;
  // The last scans stay until another source has some.
  const noaaFailed = noaaBad && !(noaaList?.length && !scans.data?.scans.length && (onLast || (unlisted && lately)));
  // Back online, a list that failed without a connection doesn't wait for its next turn.
  const { refetch: listAgain } = noaaTimes;
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && unlisted) void listAgain();
    wasOnline.current = online;
  }, [online, unlisted, listAgain]);
  const useIem = lower48 && (!noaaLayer || noaaFailed || (longLoop && !(scansFailed || (scans.isSuccess && !scans.data?.scans.length))));
  // Their format is only known once NOAA has answered. Without that it's the one they were kept in, also where the list
  // itself came out of the browser's cache: in the other one none of them would be found.
  const small = noaaOk ? undefined : (kept ?? last?.keptLoop([noaaId]))?.small;
  /** NOAA's pictures may be asked for: they can be had, or these were. */
  const pictured = noaaOk || !!kept || (gone && !!last);
  const noaaPending = !!noaaLayer && !useIem && !noaaFailed && (!pictured || !noaaList?.length);
  const spanMs = (historyMinutes > 0 ? historyMinutes : count * (isMosaic ? 5 : 6)) * 60_000;

  const scanList = useIem ? (scans.data?.scans ?? kept?.times) : undefined;
  // The rolling offset layers only ever show the last hour.
  const usingFallback = !archived && !gone && isMosaic && useIem && (scansFailed || (scans.isSuccess && !scanList?.length));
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
  const iemShown = scans.data?.product ?? kept?.product ?? iemProduct;
  const loopNow = useMemo(() => {
    // The check also settles which pictures to ask for, so there are no frames before it.
    if (!useIem && pictured && noaaLayer && noaaList?.length) return noaaFrames(noaaLayer, noaaList, count, spanMs, small);
    // The feed may answer with a related code (N0U for N0G) when the preferred one has no scans.
    if (scanList?.length) return framesFromScans(scanList, iemSite, iemShown, count, historyMinutes * 60_000);
    // Rolling-offset mosaic needs no index — a fallback for as long as there's a connection.
    if (usingFallback) return mosaicOffsetFrames(new Date(trueNow() - (rolled ? trueNow() % 300_000 : 0)), Math.min(count, 12));
    return [];
  }, [useIem, pictured, noaaLayer, noaaList, spanMs, scanList, iemSite, iemShown, count, usingFallback, rolled, historyMinutes, small]);
  const lastScan = loopNow.at(-1)?.time;
  const look = onLast && last && lastScan ? last.oldLook(lastScan, now) : null;
  const live = look === "gone" ? NO_FRAMES : loopNow;
  const source: RadarSource = !useIem && live.length ? "noaa" : "iem";
  // Future frames follow the newest scan (which stands in for "now"); each new scan rebuilds them.
  const lastLive = live.at(-1)?.time ?? 0;
  const estimating = !!nowcast?.enabled && !archived && !scansOnly;
  // With the other radars on the map: NOAA's other areas, and Canada's beyond them.
  const loopMinutes = useMemo(() => intlMinutes(live.map((f) => f.time)), [live]);
  const canada = estimating && live.length > 0 && areas.abroad.includes("eccc");
  const [canadaTimes] = useIntlTimes(canada ? ESTIMATED_ABROAD : NO_COUNTRY, loopMinutes);
  const canadaListed = canadaTimes?.data?.times;
  const canadaFailed = !!canadaTimes?.isError && !canadaListed;
  const near = useBeside(areas.others, live, minutes, estimating && isMosaic && !!noaaOk);
  const withIt = useMemo<NowcastBeside[]>(
    () => [
      ...near.beside.map(({ id, frames }) => ({ id, frames })),
      ...near.missing.map((id) => ({ id, frames: NO_FRAMES })),
      ...areas.abroad.map((id) => ({ id, frames: id !== "eccc" || canadaFailed ? NO_FRAMES : (canadaListed?.map((iso) => intlFrame(INTL_RADARS.eccc, iso)) ?? null) })),
    ],
    [near, areas.abroad, canadaListed, canadaFailed],
  );
  const sees = useMemo<Eye | null>(() => {
    const at = site && RADAR_SITES.find((s) => s.icao === site);
    return at ? { at, km: SEES_KM } : site || !areas.seen ? null : { area: areas.area ?? "conus" };
  }, [site, areas.seen, areas.area]);
  // On a weak line the estimate's own pictures wait until the scan on screen is in, also where the map has gone since.
  const [weak] = useState(weakLine);
  const [bare, setBare] = useState(true);
  const { frames: extrapolated, coming: estimateComing, gap, without } = useNowcast(live, nowcast?.map ?? null, estimating, withIt, sees, nowcast?.leaveOut, weak && bare);
  // The previous set stays up while a new scan's is computed: only what's still ahead of the newest scan.
  // After sleep the newest scan is hours old until the next is here: what was coming then, or that nothing was, says nothing of the next hour.
  const past = now - lastLive > OLD_MIN * 60_000;
  const ahead = useMemo(() => (past ? [] : extrapolated.filter((f) => f.time > lastLive)), [past, extrapolated, lastLive]);
  // The model forecast picks up where future radar ends, or will end.
  const lastAhead = ahead.at(-1)?.time ?? (estimateComing ? lastLive + NOWCAST_LEADS.at(-1)! * 60_000 : lastLive);
  const modeled = isMosaic && lower48 && areas.seen && !scansOnly && !archived && futureHours > 0 && lastLive > 0;
  // On a weak line its run, too, is only looked for once a first scan is in.
  const [asksRun, setAsksRun] = useState(false);
  if (!asksRun && !(weak && bare)) setAsksRun(true);
  const run = useHrrrRun(modeled && asksRun ? hrrrInit(lastLive) : null);
  const future = useMemo(() => (modeled && run ? run.frames(lastAhead, lastLive, futureHours, run.init) : []), [modeled, run, futureHours, lastLive, lastAhead]);
  const list = useMemo(() => (ahead.length || future.length ? [...live, ...ahead, ...future] : live), [live, ahead, future]);

  const [wanted, setPlaying] = useState(autoplay && !saves);
  // Without a map there is nothing to play on. The steps stay: the time, and the archive's warnings, go by them.
  const draws = useCanDraw();
  const playing = draws && wanted;
  // Once asked for they stay: paused again, the loop is there to step through.
  const [asked, setAsked] = useState(false);
  if (playing && !asked) setAsked(true);
  const newestOnly = saves && !asked;
  const [ready, setReady] = useState<boolean[]>([]);
  const [failed, setFailed] = useState<boolean[]>([]);
  /** The id of the frame nothing but errors came for. */
  const [lostId, setLostId] = useState<string | null>(null);
  /** The id of the frame somebody has stepped to. */
  const [goingTo, setGoingTo] = useState<string | null>(null);
  const waits = useRef(new Set<string>());
  const [waited, setWaited] = useState(0);
  const [pictures, setPictures] = useState<boolean | null>(null);
  const [holes, setHoles] = useState<BufferStatus["bare"]>();

  // Which frame shows, and in which list. A new list is settled while rendering (as React recommends for
  // adjusting state): after it, the map would get the new list with the old place in it for a moment,
  // show another scan and ask for its pictures, on opening those of the oldest one.
  const [place, setPlace] = useState<Place>({ list: NO_FRAMES, frames: NO_FRAMES, index: 0, next: false });
  // When someone last pressed or moved something of the loop, and the time now.
  const [touchedAt, setTouchedAt] = useState(0);
  let at = place;
  if (place.list !== list) {
    // Without a map that says what's in (Pro has a clock of its own for these frames) there's nothing to wait for.
    const waits = ready.length > 0;
    const next = waits ? withScanOnScreen(list, place.frames, place.index) : list;
    at = { list, frames: next, ...placeAfterUpdate(keysOf(place.frames), place, keysOf(next), { playing, left: next !== list || now - trueTime(touchedAt) > LEFT_MS, stays }) };
    if (at.next && !waits) at = { ...at, index: keysOf(list).live - 1, next: false };
    setPlace(at);
  }
  const { frames, index } = at;
  // What's in, for the next time there's no connection. (IEM's rolling pictures have no times of their own.)
  useEffect(() => {
    if (archived || onLast || usingFallback || !last) return;
    const times = frames.filter((f, i) => !f.forecast && ready[i]).map((f) => new Date(f.time).toISOString());
    if (times.length) last.keepLoop({ times, ...(useIem ? { layer: iemId, product: iemShown } : { layer: noaaId!, small: comesSmall(noaaId!) }) });
  }, [last, archived, onLast, usingFallback, frames, ready, useIem, iemId, noaaId, iemShown]);
  const { beside, missing } = useBeside(areas.others, frames, minutes, isMosaic && !archived && !!noaaOk);
  const liveCount = useMemo(() => keysOf(frames).live, [frames]);
  const placeRef = useRef(at);
  const statusRef = useRef<Pick<BufferStatus, "ready" | "failed">>({ ready: NOT_READY, failed: NOT_READY });
  useEffect(() => {
    placeRef.current = at;
  }, [at]);

  const going = newestOnly && goingTo !== null ? frames.findIndex((f) => f.id === goingTo) : -1;
  const goingRef = useRef(going);
  useEffect(() => {
    goingRef.current = going;
  }, [going]);

  const setIndex = useCallback((i: number) => {
    placeRef.current = { ...placeRef.current, index: i, next: false };
    setPlace((p) => ({ ...p, index: i, next: false }));
  }, []);

  /** Someone uses the loop's controls: they decide where it stands. */
  const touch = useCallback((play: boolean | ((p: boolean) => boolean)) => {
    setTouchedAt(Date.now());
    setIndex(placeRef.current.index);
    setPlaying(play);
    setGoingTo(null);
  }, [setIndex]);

  /** An older scan that isn't loaded would be an empty map with a time on it, which looks like dry weather: the loop goes there once it's in. */
  const goTo = useCallback(
    (i: number) => {
      touch(false);
      if (newestOnly && i !== placeRef.current.index) setGoingTo(placeRef.current.frames[i]?.id ?? null);
      else setIndex(i);
    },
    [setIndex, touch, newestOnly],
  );
  const onWait = useCallback((layer: string, on: boolean) => {
    if (on === waits.current.has(layer)) return;
    if (on) waits.current.add(layer);
    else waits.current.delete(layer);
    setWaited((n) => n + 1);
  }, []);
  // The layers' own effects run before this one: they have said by then what they still load for that frame.
  useEffect(() => {
    if (going < 0 || waits.current.size || ready.length !== frames.length || !ready[going]) return;
    setIndex(going);
    setGoingTo(null);
  }, [going, ready, frames, waited, setIndex]);

  const onStatus = useCallback(
    (s: BufferStatus) => {
      statusRef.current = s;
      setBare(s.pictures !== false && !s.ready.some(Boolean));
      setReady(s.ready);
      setFailed(s.failed);
      setPictures(s.pictures);
      setHoles(s.bare);
      const loop = keysOf(placeRef.current.frames);
      if (placeRef.current.next && newestIsIn(loop, s.ready)) setIndex(loop.live - 1);
    },
    [setIndex],
  );

  const page = useContext(PageMode);
  const [veiled, veil] = useState(false);
  const held = useRef(false);
  const hold = useCallback((on: boolean) => {
    held.current = on;
  }, []);

  const comingRef = useRef(estimateComing);
  useEffect(() => {
    comingRef.current = estimateComing;
  }, [estimateComing]);

  const playsToRef = useRef(playsTo);
  useEffect(() => {
    playsToRef.current = playsTo;
  }, [playsTo]);

  // Playback clock (setTimeout chain: exact per-frame delays incl. last-frame dwell). It runs on when the list changes:
  // our estimate and new scans come in while it waits.
  const plays = playing && frames.length > 1;
  useEffect(() => {
    if (!plays) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      // A picture of this scan stands over the map; or someone is on their way to another page, and a new picture now
      // would only hold that up.
      if (held.current || leaving(page)) {
        timer = setTimeout(tick, 50);
        return;
      }
      // Hidden (a background tab, the desktop app in the tray): hold the frame, nobody's watching.
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, 1000);
        return;
      }
      const { frames, index: cur } = placeRef.current;
      const { ready, failed } = statusRef.current;
      const { live } = keysOf(frames);
      const end = framesTo(frames, playsToRef.current);
      const next = playsToRef.current && end > 0 ? nextIndexTo(end, cur, ready, failed, live) : nextPlayableIndex(cur, ready, failed, live, playableUntil(frames, statusRef.current, comingRef.current));
      if (next !== cur) setIndex(next);
      // Under a warning the eye has to rest on now, where the storm's arrow is, not only on the hour's end.
      const rests = playsToRef.current && next === live - 1 ? live : end;
      timer = setTimeout(tick, next === cur ? LOOK_AGAIN_MS : frameDelayMs(next, rests, speed));
    };
    timer = setTimeout(tick, frameDelayMs(placeRef.current.index, placeRef.current.frames.length, speed));
    return () => clearTimeout(timer);
  }, [plays, speed, setIndex, page]);

  // Future radar is one picture of the view it was made for. Where the map moves past its edge while the loop plays,
  // the loop goes on from the newest scan, whose tiles come in as the map moves. Standing still, it stays where it was put.
  const moving = nowcast?.map ?? null;
  useEffect(() => {
    if (!playing || !moving) return;
    const check = () => {
      const { frames, index } = placeRef.current;
      const to = placeOffPicture(frames, index, () => viewOf(moving).bounds);
      if (to !== index) setIndex(to);
    };
    moving.on("move", check);
    return () => void moving.off("move", check);
  }, [playing, moving, setIndex]);

  const step = useCallback(
    (delta: number) => {
      goTo(stepIndex(goingRef.current >= 0 ? goingRef.current : placeRef.current.index, delta, placeRef.current.frames.length));
    },
    [goTo],
  );

  const drawn = useMemo(() => ({ frames, index: Math.min(index, Math.max(0, frames.length - 1)) }), [frames, index]);
  const named = !veiled && mayNameScans({ pictures, approximate: usingFallback, online: !onLast });
  const shown = named ? frames : NO_FRAMES;
  // Nobody says "no radar here" before it's known. The clock's times wait for the first picture; with a connection it's either on its way or it fails.
  const isLoading = !gone && (areas.asking === "loading" || noaaPending || (useIem && scans.isLoading) || (!named && (veiled || (pictures == null && !ready.some(Boolean))) && frames.length > 0));
  const unavailable = shown.length || isLoading ? null : areas.asking && !gone ? "unknown" : nowhere ? "nowhere" : noArchive ? "no-archive" : gone ? "offline" : frames.length || (!lower48 && noaaFailed) ? "failed" : null;

  const offline = gone && shown.length > 0;
  // One whose pictures never came isn't the last there is.
  const oldAt = frames.findLast((f, i) => !f.forecast && ready[i])?.time ?? lastScan;
  const shade = look === "color" && last!.oldLook(oldAt!, now) !== "color" ? "gray" : look;

  const aim = going < 0 ? drawn.index : going;
  // A new try takes "failed" back before anything has come, and the map is still empty: it's lost until a picture of it is in.
  const aimed = shown[aim];
  const lost = aimed && !ready[aim] && (failed[aim] || aimed.id === lostId) ? aimed : undefined;
  if ((lost?.id ?? null) !== lostId) setLostId(lost?.id ?? null);

  const holed = holes?.size ? shown.filter((f, i) => holes.has(f.id) && (playing || i === drawn.index)) : [];

  return {
    frames: shown,
    index: named ? drawn.index : 0,
    drawn,
    offline,
    old: shade && last && oldAt ? { at: oldAt, look: shade, words: (now, t) => last.oldWords(oldAt, now, gone, t) } : null,
    // Without a map no picture ever comes: nothing waits for one.
    busy: weak && bare && draws,
    unavailable,
    area: isMosaic ? areas.area : null,
    foreign: isMosaic && !!areas.area && !areas.seen,
    ownColors: isMosaic && !!areas.area && !areas.seen && areas.abroad.some((id) => id !== "eccc" && INTL_RADARS[id].times !== "own"),
    own: isMosaic && !!areas.area && !areas.seen ? areas.abroad.flatMap((id) => (INTL_RADARS[id].times === "own" ? INTL_RADARS[id].agency : [])).join(", ") : undefined,
    canada: isMosaic && areas.canada,
    pastNoaa: isMosaic && areas.seen && areas.abroad.includes("eccc"),
    beside,
    missing,
    gap: named && live.length && !ahead.length ? (past && (gap === "dry" || gap === "few" || extrapolated.length) ? "failed" : gap) : null,
    noModel: named && modeled && !future.length ? (run === null && asksRun ? "missing" : "coming") : null,
    without,
    playing: playing && !unavailable,
    newestOnly,
    going: named ? going : -1,
    lost,
    bare: holed[0],
    part: holed.some((f) => holes!.get(f.id)) || (playing && ready.some(Boolean)),
    holes,
    onWait,
    ready: named ? ready : NOT_READY,
    buffered: named ? ready.filter(Boolean).length : 0,
    crossfadeMs: crossfadeFor(speed, crossfade),
    isLoading,
    error: usingFallback || !useIem ? null : scans.error,
    usingFallback,
    source,
    sourceLabel: source === "noaa" && noaaLayer && !(isMosaic && !areas.seen) ? noaaLayer.label : null,
    product: iemShown,
    liveCount: named ? liveCount : 0,
    estimateComing,
    setIndex: goTo,
    toggle: () => touch((p) => !p),
    play: () => touch(true),
    pause: () => touch(false),
    step,
    onStatus,
    hold,
    veiled,
    veil,
  };
}
