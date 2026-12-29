"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAlertText } from "@/hooks/later-queries";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import { useInsets } from "@/hooks/use-insets";
import { hasEnded } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { airFormat, layoutAir, type AirFormat, type AirLayout, type Measure } from "@/lib/broadcast/layout";
import { keepPicture, readyToKeep } from "@/lib/broadcast/held";
import { acrossBorder, nearWarnings, pickLead } from "@/lib/broadcast/lead";
import type { BoxAt } from "@/lib/broadcast/map-layout";
import { airModel, MAX_TICKS, TICK_SECONDS, type AirFrame, type AirInput, type Nearby, type WarningsState } from "@/lib/broadcast/model";
import type { BroadcastLook } from "@/lib/broadcast/look";
import { paintAir } from "@/lib/broadcast/paint";
import { motionIn, warnedPlaces } from "@/lib/broadcast/places";
import { airSign } from "@/lib/broadcast/sign";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import type { BBox, LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import type { ExportLoopOptions } from "@/lib/radar/export-loop";
import { isStriped, type RadarFrame } from "@/lib/radar/frames";
import type { ProductFamily } from "@/lib/radar/products";
import { nearestSites } from "@/lib/radar/site-utils";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore, type BroadcastParts, type BroadcastScene } from "@/store/broadcast-store";
import { APP_LOGO } from "./air-graphics";
import { useAirCamera, useBoxSide } from "./use-air-camera";
import { useAirMeasure } from "./use-air-measure";
import { useAirWarnings } from "./use-air-warnings";
import { useCredits } from "./use-credits";
import { mapAlive } from "../map/map-context";

const airFrame = (f: Pick<RadarFrame, "time" | "forecast" | "nowcast" | "unknown" | "approximate">): AirFrame => ({
  time: f.time,
  kind: f.nowcast ? "extrapolated" : f.forecast ? "forecast" : "radar",
  approximate: f.approximate,
  striped: isStriped(f),
});

/** A scene farther than this from every U.S. radar shows nothing of the U.S., the only country whose warnings are here. */
const ABROAD_KM = 460;

const NO_PARTS: BroadcastParts = { bug: false, clock: false, counts: false, lower: false, ticker: false, path: false, drawing: false };

/** The parts that are on the picture: the switches, unless all of them are hidden for the moment. */
export function useAirParts(): BroadcastParts {
  const parts = useBroadcastStore((s) => s.parts);
  return useAirStore((s) => s.bare) ? NO_PARTS : parts;
}

/** The part of the world on screen, read when the map comes to rest. */
function useBounds(map: MlMap | null, on: boolean): BBox | null {
  const [box, setBox] = useState<BBox | null>(null);
  useEffect(() => {
    if (!map || !on) return;
    const read = () => {
      const b = map.getBounds();
      setBox({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
    };
    read();
    map.on("moveend", read);
    return () => {
      map.off("moveend", read);
    };
  }, [map, on]);
  return on ? box : null;
}

/** Whose turn it is in the ticker. It goes on from the one it stands at, also when the list changes meanwhile. */
function useTurn(ids: readonly string[], seconds: number, on: boolean): number {
  const [at, setAt] = useState<{ id: string | undefined; n: number }>({ id: undefined, n: 0 });
  const found = at.id ? ids.indexOf(at.id) : -1;
  const turn = found >= 0 ? found : Math.min(at.n, Math.max(0, ids.length - 1));
  const latest = useRef({ ids, turn });
  useEffect(() => {
    latest.current = { ids, turn };
  });
  const many = ids.length > 1;
  useEffect(() => {
    if (!on || !many) return;
    const timer = setInterval(() => {
      const { ids, turn } = latest.current;
      const n = (turn + 1) % Math.max(1, ids.length);
      setAt({ id: ids[n], n });
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [on, many, seconds]);
  return turn;
}

/** The map's fast list has warnings without their words; once those are here, what only they say is added: the counties, the tags, the motion. */
function withFull(a: WeatherAlert, full: AlertTextResponse | undefined): WeatherAlert {
  const b = full?.alert;
  if (!a.lean || !b) return a;
  return { ...a, areaDesc: a.areaDesc || b.areaDesc, states: a.states ?? b.states, tags: a.tags.length ? a.tags : b.tags, description: a.description || b.description, motion: a.motion ?? b.motion, sender: b.sender || a.sender };
}

/** Longest wait for a map that doesn't come to rest or lacks a piece. */
const WHOLE_MS = 15_000;

/** True from the first time the picture is all there: what it says, and the map at rest with its tiles. */
function useWhole(map: MlMap | null, there: boolean): boolean {
  const [whole, setWhole] = useState(false);
  const latest = useRef(there);
  useEffect(() => {
    latest.current = there;
  });
  useEffect(() => {
    if (!map || whole) return;
    let since: number | null = null;
    let rest = 0;
    const timer = setInterval(() => {
      if (!latest.current) return;
      since ??= performance.now();
      // (One whose graphics were taken away has no tiles to ask for.)
      rest = !mapAlive(map) || map.isMoving() || !map.areTilesLoaded() ? 0 : rest + 1;
      // Twice in a row: the way to the warning may only be starting.
      if (rest > 1 || performance.now() - since > WHOLE_MS) setWhole(true);
    }, 400);
    return () => clearInterval(timer);
  }, [map, whole]);
  return whole;
}

/** The station's logo, decoded once for the frames of a video. */
function useLogo(logo: string | null) {
  const ref = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const img = new Image();
    img.src = logo ?? APP_LOGO;
    ref.current = img;
  }, [logo]);
  return ref;
}

export interface AirOptions {
  map: MlMap | null;
  /** Null in the Pro view, whose panels have radars of their own. */
  loop: RadarLoop | null;
  /** The Pro view's: whether its loop runs, and its newest scan. */
  panels?: { playing: boolean; newest: number | null };
  family: ProductFamily;
  place: LatLon & { name: string };
  /** Everything on the map, for a pick of another kind than the storm warnings. */
  all?: readonly WeatherAlert[];
  /** The zoom the place is shown at when no warning leads. */
  openingZoom: number;
  scene: BroadcastScene | null;
  timeZone?: string;
  dark: boolean;
  size: { width: number; height: number };
  /** This many window pixels at the foot are covered by buttons: the storm goes above them. */
  below?: number;
  /** False: the next picture, while viewers still see the one that's held. */
  holds?: boolean;
  /** A clip is being made of it. */
  clip?: boolean;
}

export interface Air {
  lead: WeatherAlert | null;
  warnings: WeatherAlert[];
  state: WarningsState;
  nearby: Nearby;
  /** The place's, as far as it is known. */
  timeZone?: string;
  /** The leading warning's motion line and the towns its text names. */
  motion: WeatherAlert["motion"];
  named: string[];
  now: number;
  archived: boolean;
  /** Viewers see a picture that's held: its map has to stand still too. */
  still: boolean;
  /** The loop underneath has left the scan that's held. */
  moved: boolean;
  format: AirFormat;
  /** Null until the window's size is known. */
  layout: AirLayout | null;
  measure: Measure;
  /** Draws the same picture into the frames of an exported clip, as the replay a clip is. */
  overlay: NonNullable<ExportLoopOptions["overlay"]>;
}

/**
 * The on-air picture as it is right now: which warning leads, what the
 * picture says (lib/broadcast/model.ts) and where that stands (layout.ts),
 * for the window's size. Also brings the map to the warning that leads.
 */
export function useAir({ map, loop, panels, family, place, all, openingZoom, scene, timeZone: known, dark, size, below = 0, holds = true, clip = false }: AirOptions): Air {
  const t = useT();
  const times = useTimePrefs();
  const { name, tagline, accent, logo, live, look: chosen } = useBroadcastStore();
  const parts = useAirParts();
  // A ticker that runs would stand still on its first warnings in a clip, made picture by picture, and for someone who asked for less motion: they take turns instead.
  const calm = useMediaQuery("(prefers-reduced-motion: reduce)");
  const look = useMemo<BroadcastLook>(() => ((calm || clip) && chosen.tickerMode === "scroll" ? { ...chosen, tickerMode: "one" } : chosen), [chosen, calm, clip]);
  const { pick, held: holding, follow } = useAirStore();
  // The Pro view's panels go on by themselves, so there's no picture to hold.
  const held = holding && holds && !!loop;
  const [kept, setKept] = useState<AirInput | null>(null);
  const still = held && !!kept;
  const { now, clock, archived, warnings, state, standsIn, old, local, canada, zone, across } = useAirWarnings(scene);
  const timeZone = known ?? zone;
  const { measure, family: letters } = useAirMeasure();
  const credits = useCredits(map);
  const view = useBounds(map, !!scene);

  // ── Which warning leads ──
  const [before, setBefore] = useState<string | null>(null);
  const picked = useMemo(() => pickLead({ now, pick, warnings, all, place, own: local.bare, view: scene ? view : null, before }), [now, pick, warnings, all, place, local.bare, scene, view, before]);
  if ((picked?.id ?? null) !== before) setBefore(picked?.id ?? null);
  const full = useAlertText(parts.lower ? picked : null).data;
  const lead = useMemo(() => (parts.lower && picked ? withFull(picked, full) : null), [parts.lower, picked, full]);
  const leadText = lead?.description || full?.alert?.description || full?.text || null;
  const named = useMemo(() => (lead ? warnedPlaces(lead, leadText).towns : []), [lead, leadText]);
  const motion = useMemo(() => (lead ? (lead.motion ?? motionIn(leadText, lead.sent)) : null), [lead, leadText]);

  // ── The ticker ──
  const message = look.tickerMessage.trim() !== "";
  const ids = useMemo(() => (state === "ready" ? [...(message ? ["message"] : []), ...warnings.slice(0, MAX_TICKS).map((w) => w.id)] : []), [message, warnings, state]);
  const one = parts.ticker && look.tickerMode === "one";
  const turn = useTurn(ids, TICK_SECONDS[look.tickerSpeed], one && !still);
  const tick = one ? (warnings[turn - (message ? 1 : 0)] ?? null) : null;
  const tickFull = useAlertText(tick).data;
  const told = useMemo(() => (tick && tickFull?.alert ? warnings.map((w) => (w === tick ? withFull(w, tickFull) : w)) : warnings), [tick, tickFull, warnings]);
  const turnText = tickFull?.text ?? null;

  // ── What the picture says ──
  const frames = useMemo(() => loop?.frames.map(airFrame) ?? [], [loop?.frames]);
  const frame = frames[loop?.index ?? 0] ?? null;
  const newest = useMemo(() => frames.reduce<number | null>((m, f) => (f.kind === "radar" && (m == null || f.time > m) ? f.time : m), null), [frames]);
  const sign = airSign({ replay: archived, playing: (loop ?? panels)?.playing ?? true, loading: !!loop && (loop.isLoading || !frames.length), newest: loop ? newest : (panels?.newest ?? null), now: clock, live });
  const near = useMemo(() => (lead ? 0 : nearWarnings({ warnings, place, own: local.bare, view: scene ? view : null }).length), [lead, warnings, place, local.bare, scene, view]);
  const covered = useMemo(() => (scene ? nearestSites(scene, 1)[0]!.distanceKm <= ABROAD_KM : local.covered), [scene, local.covered]);
  const beyond = useMemo(() => (across ? acrossBorder(across, { place, view: scene ? view : null }) : null), [across, place, scene, view]);
  // The only one of these countries whose warnings this map draws (hooks/queries: OLD_GERMANY).
  const theirs = useMemo(() => covered === false && !scene && timeZone === "Europe/Berlin" && !!all?.some((a) => a.source === "dwd" && !hasEnded(a, now)), [covered, scene, timeZone, all, now]);
  const nearby = useMemo<Nearby>(() => ({ standsIn, old: old || (!scene && local.unread), warnings: near, other: scene ? null : local.other, color: local.color, all: !scene && local.all, covered, across: beyond, ...(theirs && { theirs }), ...(canada && { canada }) }), [standsIn, old, near, scene, local.unread, local.other, local.color, local.all, covered, beyond, theirs, canada]);
  const radarFailed = !!loop?.unavailable;
  const noRadar = loop?.unavailable === "nowhere";
  const tileUrl = loop?.frames[loop.index]?.tileUrl ?? null;
  const hasRadar = !!loop;
  const said = useMemo<AirInput>(
    () => ({
      t,
      times,
      timeZone,
      now,
      dark,
      sign,
      station: { name, tagline, accent, logo },
      parts,
      look,
      radar: hasRadar ? { family, tileUrl, frame, frames, failed: radarFailed, none: noRadar, canada: loop?.canada } : null,
      warnings: told,
      state,
      lead,
      leadText,
      place: scene?.name ?? place.name,
      scene: !!scene,
      nearby,
      turn,
      turnText,
      credits,
    }),
    [t, times, timeZone, now, dark, sign, name, tagline, accent, logo, parts, look, hasRadar, tileUrl, family, frame, frames, radarFailed, noRadar, loop?.canada, told, state, lead, leadText, scene, place.name, nearby, turn, turnText, credits],
  );
  const whole = useWhole(map, state !== "loading" && (radarFailed || !!loop?.ready[loop.index]));
  const [ran, setRan] = useState(false);
  if (whole && !held && !ran) setRan(true);
  const ready = readyToKeep({ whole, ran, playing: !!loop?.playing, frame: frame?.time ?? null, newest });
  const keep = keepPicture(kept, { held, ready, said });
  if (keep !== kept) setKept(keep);
  const input = keep ?? said;
  // The controls say since when viewers see the same picture, and that it's an old storm's.
  useEffect(() => {
    if (kept) useAirStore.setState({ heldSince: Date.now(), heldReplay: kept.sign === "replay" });
  }, [kept]);
  const model = useMemo(() => airModel(input), [input]);

  // ── Where it stands ──
  // On a phone the picture lies behind the phone's own clock, and held sideways beside its camera.
  const insets = useInsets();
  const format = useMemo(() => {
    const f = airFormat(size.width, size.height);
    const above = typeof window === "undefined" ? 0 : Math.max(0, (window.innerHeight - size.height) / 2);
    // Beside the buttons it doesn't reach the other side of the screen.
    const box = map?.getContainer().getBoundingClientRect();
    const inset = box && {
      left: Math.max(0, insets.left - box.left) / f.k,
      right: Math.max(0, insets.right - (window.innerWidth - box.right)) / f.k,
      bottom: Math.max(0, insets.bottom - (window.innerHeight - box.bottom)) / f.k,
    };
    return { ...f, clear: Math.max(0, insets.top - above) / f.k, inset };
  }, [size.width, size.height, insets, map]);
  const arrange = useCallback(
    (side: BoxAt) => {
      const l = layoutAir(model, format, measure, side);
      const h = Math.min(l.free.h, format.H - below / format.k - l.free.y);
      return below ? { ...l, free: { ...l.free, h: Math.max(h, 0.4 * l.free.h) } } : l;
    },
    [model, format, measure, below],
  );
  const side = useBoxSide({ map, area: input.lead?.geometry ?? null, format, boxAt: input.look.boxAt, held: still, arrange });
  const sized = size.width > 0 && size.height > 0;
  const layout = useMemo(() => (sized ? arrange(side) : null), [sized, arrange, side]);
  useAirCamera({ map, lead, place, openingZoom, size, format, side: look.boxAt === "top" ? "top" : "bottom", arrange, active: sized && follow && !still && !scene });

  // ── The exported video ──
  const image = useLogo(input.station.logo ?? null);
  const overlay = useCallback<NonNullable<ExportLoopOptions["overlay"]>>(
    (ctx, w, h, f) => {
      const f2 = airFormat(w, h);
      // A clip is seen later: it's always a replay with its date, never live.
      const clip = airModel({ ...input, sign: "replay", radar: input.radar && { ...input.radar, frame: airFrame({ ...f, time: f.at }) } });
      const img = image.current;
      paintAir(ctx, layoutAir(clip, f2, measure, side), { scale: f2.k, fontFamily: letters, logo: img?.complete && img.naturalWidth ? img : null });
    },
    [input, measure, letters, side, image],
  );

  const moved = still && frame?.time !== kept.radar?.frame?.time;
  return { lead, warnings, state, nearby, timeZone, motion, named, now, archived, still, moved, format, layout, measure, overlay };
}
