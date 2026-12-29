"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";
import { useIntlTimes, useNoaaTimes, useRadarProducts } from "@/hooks/radar-queries";
import { useRadarLayer, type LayerLoop } from "@/hooks/use-radar-layer";
import { useRadarLoop } from "@/hooks/use-radar-loop";
import { useVolumeList } from "@/hooks/use-volume-list";
import { newestOnly } from "@/lib/newest-only";
import { listLevel3, newest } from "@/lib/pro/nexrad/aws";
import { decodedFrame, decodedVersion, hasTrail, holdDecodes, jobKey, liveJob, maxTrailSweeps, peekDecoded, subscribeDecoded, type DecodeJob } from "@/lib/pro/nexrad/client";
import type { TdsMark } from "@/lib/pro/nexrad/derive";
import type { DeriveSpec } from "@/lib/pro/nexrad/protocol";
import { archiveNote, l3CodeFor, mrmsLayer, PRO_PRODUCTS, satelliteFrames, satelliteAsk, type ProProductId } from "@/lib/pro/products";
import type { Sweep } from "@/lib/pro/nexrad/sweep";
import { sweepColors } from "@/lib/pro/nexrad/sweep-colors";
import { paletteScale, type Palette } from "@/lib/pro/palettes";
import type { DecodedScaleId, ValueScale } from "@/lib/pro/scales";
import { fetchServerIndex, PRO_SERVER, serverFrames } from "@/lib/pro/server";
import type { ResolvedSrvMotion } from "@/lib/pro/storm-tools";
import { firstFrame, useProSync } from "@/lib/pro/sync";
import { iemSiteId, type RadarFrame } from "@/lib/radar/frames";
import { intlFrame } from "@/lib/radar/intl";
import { credited } from "@/lib/radar/own/credits";
import { PRO_RADARS } from "@/lib/radar/intl-pro";
import { noaaFrames, noaaTilesUsable } from "@/lib/radar/noaa";
import { FAMILIES, resolveTilts, TILTS, type ProductFamily, type ResolvedTilt, type TiltPrefix } from "@/lib/radar/products";
import { throughGoes } from "@/lib/radar/goes-client";
import { useSatelliteThere } from "@/hooks/use-satellite-there";
import { pickSatellite } from "@/lib/radar/satellite";
import { getSite } from "@/lib/radar/site-utils";
import { PROBLEM_WORDS } from "@/lib/pro/layers/words";
import { useAppStore } from "@/store/app-store";
import type { ShownLayer } from "@/store/layer-draft";
import { usePalette } from "@/store/palette-store";
import { useProStore } from "@/store/pro-store";
import { usePro } from "./pro-context";
import type { ProCaps } from "./use-pro-caps";

/** Everything a pane knows about its product's loop. */
export interface PaneFeed {
  frames: RadarFrame[];
  family: ProductFamily | null;
  /** Tilts the pane can switch between (site products). */
  tilts: ResolvedTilt[];
  /** The tilt actually shown. */
  tilt: ResolvedTilt | null;
  /** Level II: the volume's elevation angles. */
  elevations?: number[];
  /** Where the data comes from: "NOAA KTLX SR", "IEM", "MRMS", "GIBS", "NOAA L3 TLX N0C". */
  source: string;
  loading: boolean;
  /** Nothing to show (no scans, source unreachable). */
  empty: boolean;
  /** The data source lists the site's products and this one isn't among them. */
  missing?: boolean;
  /** Why there's nothing (shown instead of the generic note). */
  note?: string;
  /** Colour scale of decoded or server products (tile products are recognised from their URLs). */
  scale?: ValueScale | null;
  /** Frames hold decoded radar: the readout reads exact values instead of colours. */
  decoded?: boolean;
  /** Decoded products: the radar, product and tilt of these frames. Right after a switch they're still those of the last one. */
  of?: string;
  /** Decoded products: which scale they're on (for picking a colour table). */
  scaleId?: DecodedScaleId;
  /** Level II velocity: the Dealias velocity setting applies. */
  dealias?: boolean;
  /** Debris signatures by frame time (the Level II debris product). */
  marks?: ReadonlyMap<number, TdsMark[]>;
  /** The frames are someone's own radar layer: its name, legend, mistakes and what's missing. */
  layer?: LayerLoop;
}

export const EMPTY_FEED: PaneFeed = { frames: [], family: null, tilts: [], tilt: null, source: "", loading: true, empty: false };

interface SourceProps {
  product: ProProductId;
  site: string;
  tilt: TiltPrefix;
  elev: number;
  frameCount: number;
  /** This pane sets the loop's times (so satellite panes don't follow themselves). */
  basis: boolean;
  caps: ProCaps;
  onFeed: (f: PaneFeed) => void;
  /** Looking back at the archive: the loop ends at this past time (set by FrameSource). */
  until?: number | null;
  /** The storm motion Level II storm-relative velocity takes out. */
  srv?: ResolvedSrvMotion | null;
}

/** Report a feed upward whenever what it shows changes. */
function useReport(onFeed: (f: PaneFeed) => void, feed: PaneFeed) {
  const { frames, family, tilts, tilt, elevations, source, loading, empty, missing = false, note, scale, decoded, of, scaleId, dealias, marks, layer } = feed;
  useEffect(() => {
    onFeed({ frames, family, tilts, tilt, elevations, source, loading, empty, missing, note, scale, decoded, of, scaleId, dealias, marks, layer });
  }, [onFeed, frames, family, tilts, tilt, elevations, source, loading, empty, missing, note, scale, decoded, of, scaleId, dealias, marks, layer]);
}

const noTilts: ResolvedTilt[] = [];

/** Every Level III tilt, for products decoded from AWS (all six are published). */
const tiltsFor = (letter: string): ResolvedTilt[] => TILTS.map((t) => ({ ...t, code: `${t.prefix}${letter}` }));

function SiteSource({ product, site, tilt, frameCount, onFeed }: SourceProps) {
  const def = PRO_PRODUCTS[product];
  const family = def.kind === "site" ? def.family : "reflectivity";
  const letter = def.kind === "site" ? def.l3Letter : undefined;
  const products = useRadarProducts(iemSiteId(site));
  const available = useMemo(() => (products.data?.products.length ? new Set(products.data.products) : null), [products.data]);
  const iemTilts = useMemo(() => resolveTilts(family, available), [family, available]);
  // Reflectivity and velocity switch to decoded Level III above the lowest tilt, so offer all six.
  const tilts = useMemo(() => (letter ? tiltsFor(letter) : iemTilts), [letter, iemTilts]);
  const chosen = tilts.find((x) => x.prefix === tilt) ?? tilts[0] ?? null;
  const code = iemTilts.find((x) => x.prefix === "N0")?.code ?? `N0${FAMILIES[family].letters[0]}`;
  const loop = useRadarLoop({ site, product: letter ? `N0${FAMILIES[family].letters[0]}` : (chosen?.code ?? code), frameCount, speed: 1, crossfade: false, autoplay: false });
  const { frames } = loop.drawn;
  useReport(onFeed, {
    frames,
    family,
    tilts,
    tilt: chosen,
    source: loop.sourceLabel ? `NOAA ${loop.sourceLabel}` : `IEM ${site} ${chosen?.code ?? code}`,
    loading: loop.isLoading && !frames.length,
    empty: !loop.isLoading && !frames.length,
    // IEM listed the site's products and this family isn't among them.
    missing: !letter && !!available && !iemTilts.length && !frames.length,
  });
  return null;
}

const NO_CUTS: readonly number[] = [];

/** Decoded sweeps' colours in a picked colour table, worked out once per sweep and table. */
const recoloured = new WeakMap<Sweep, Map<string, Uint8Array>>();
function coloursIn(sweep: Sweep, scaleId: DecodedScaleId, palette: Palette): Uint8Array {
  let byPalette = recoloured.get(sweep);
  if (!byPalette) recoloured.set(sweep, (byPalette = new Map()));
  let colors = byPalette.get(palette.id);
  if (!colors) byPalette.set(palette.id, (colors = sweepColors(sweep, paletteScale(scaleId, palette))));
  return colors;
}

/** A product's colour table and the scale it makes (stable while neither changes, so feeds don't churn). */
function useDecodedScale(scaleId: DecodedScaleId) {
  const palette = usePalette(scaleId);
  const scale = useMemo(() => paletteScale(scaleId, palette), [scaleId, palette]);
  return { palette, scale };
}

/**
 * Decode a list of files (once each, cached) and return the frames that are
 * ready, in order, in the picked colour table (the worker colours them in
 * the standard one).
 */
function useDecodedFrames(jobs: readonly { job: DecodeJob; time: number }[], scaleId: DecodedScaleId, palette: Palette | null, basis: boolean) {
  const { sync } = usePro();
  // Held while shown: other panes' decodes don't evict this pane's frames.
  useEffect(() => holdDecodes(jobs.map((j) => j.job), firstFrame(jobs.map((j) => j.time), sync.getState(), basis)), [jobs, sync, basis]);
  // Re-render as frames land (anywhere); `readyKey` below decides whether this pane's changed.
  useSyncExternalStore(subscribeDecoded, decodedVersion, () => 0);
  // Identity only changes when the set of finished frames does.
  // (Newlines and tabs between them: job keys themselves contain "|".)
  const readyKey = jobs
    .map((j) => {
      const f = decodedFrame(j.job);
      return f ? `${f.key}\t${f.id}\t${f.windCheck ?? ""}` : "";
    })
    .join("\n");
  const { frames, marks } = useMemo(() => {
    const keys = readyKey.split("\n");
    const marks = new Map<number, TdsMark[]>();
    const frames = jobs.flatMap(({ time }, i): RadarFrame[] => {
      const e = keys[i] ? peekDecoded(keys[i].split("\t")[0]!) : undefined;
      if (e?.state !== "done") return [];
      if (e.frame.marks) marks.set(time, e.frame.marks);
      // A new id for new colours: the GPU layer uploads each frame once per id.
      const id = palette ? `${e.frame.id}#${palette.id}` : e.frame.id;
      const colors = palette ? coloursIn(e.frame.sweep, scaleId, palette) : e.frame.colors;
      return [{ id, time, tileUrl: "", maxzoom: 0, sweep: { sweep: e.frame.sweep, colors }, ...(e.frame.windCheck && { windCheck: e.frame.windCheck }) }];
    });
    return { frames, marks: marks.size ? marks : undefined };
  }, [jobs, readyKey, scaleId, palette]);
  let failed = 0;
  // A constant when there are none: a new [] each render would re-report the feed forever.
  let cuts: readonly number[] = NO_CUTS;
  let elevation: number | null = null;
  for (const { job } of jobs) {
    const f = decodedFrame(job);
    const e = f ? undefined : peekDecoded(jobKey(job));
    if (f) {
      if (f.cuts.length) cuts = f.cuts;
      elevation = f.sweep.elevation;
    } else if (e?.state === "error") {
      failed++;
      if (e.cuts?.length) cuts = e.cuts;
    }
  }
  return { frames, marks, failed, cuts, elevation };
}

/** The older Level III code for the same moment: reflectivity and velocity before the super-res products. */
const OLDER_CODE: Record<string, string> = { B: "Q", G: "U" };

function L3Source({ product, site, tilt, frameCount, basis, onFeed, until = null }: SourceProps) {
  const def = PRO_PRODUCTS[product];
  const code = l3CodeFor(product, tilt, until != null)!;
  const site3 = iemSiteId(site);
  const scaleId = def.kind === "l3" || def.kind === "site" ? (def.scale ?? "ref") : "ref";
  const letter = def.kind === "l3" ? def.letter : def.kind === "site" ? def.l3Letter : undefined;
  const spanMin = frameCount * 7 + 20;
  const list = useQuery({
    queryKey: ["pro-l3", site3, code, spanMin, until],
    queryFn: async ({ signal }) => {
      const since = (until ?? Date.now()) - spanMin * 60_000;
      const files = await listLevel3(site3, code, since, signal, until ?? undefined);
      // Before 2022 the archive has the 8-bit codes (N0Q, N0U) instead of the super-res ones (N0B, N0G).
      const older = until != null && !files.length ? OLDER_CODE[code[2]!] : undefined;
      if (older) return { code: code.slice(0, 2) + older, files: await listLevel3(site3, code.slice(0, 2) + older, since, signal, until ?? undefined) };
      return { code, files };
    },
    // The past doesn't change.
    refetchInterval: until != null ? false : 60_000,
    staleTime: until != null ? Infinity : 30_000,
    retry: 1,
  });
  const jobs = useMemo(
    () => newest(list.data?.files ?? [], frameCount).map((f) => ({ time: f.time, job: { kind: "l3", url: f.url, scale: scaleId } as DecodeJob })),
    [list.data, frameCount, scaleId],
  );
  const { palette, scale } = useDecodedScale(scaleId);
  const { frames, failed, elevation } = useDecodedFrames(jobs, scaleId, palette, basis);
  // Nominal angles, except the shown tilt's actual one (it varies with the scan pattern).
  const tilts = useMemo(() => (letter ? tiltsFor(letter).map((x) => (x.prefix === tilt && elevation != null ? { ...x, angle: elevation } : x)) : noTilts), [letter, tilt, elevation]);
  const shown = tilts.find((x) => x.prefix === tilt) ?? null;
  useReport(onFeed, {
    frames,
    family: def.kind === "site" ? def.family : null,
    tilts,
    tilt: shown,
    source: `NOAA Level III ${site3} ${list.data?.code ?? code}`,
    loading: list.isLoading || (jobs.length > 0 && !frames.length && failed < jobs.length),
    empty: list.isError || (list.isSuccess && !jobs.length) || (jobs.length > 0 && failed === jobs.length),
    scale,
    decoded: true,
    of: `${site}|${product}|${tilt}`,
    scaleId,
  });
  return null;
}

function VolumeSource({ product, site, elev, frameCount, basis, onFeed, until = null, srv = null }: SourceProps) {
  const def = PRO_PRODUCTS[product];
  const moment = def.kind === "l2" ? def.moment : "REF";
  const scaleId = def.kind === "l2" ? def.scale : "ref";
  const kind = def.kind === "l2" ? def.derive : undefined;
  // Velocity is unfolded in the decoder unless the setting is off (the flag is part of each frame's cache key).
  // NROT and debris always unfold it (derive.ts); storm-relative velocity follows the setting.
  const dealiasOn = useProStore((s) => s.dealias);
  const dealias = moment === "VEL" && dealiasOn && kind !== "nrot" ? true : undefined;
  const toward = srv ? Math.round(srv.towardDeg) % 360 : null;
  const speed = srv ? Math.round(srv.speedKt) : null;
  const derive = useMemo<DeriveSpec | undefined>(
    () => (kind === "srv" ? (toward != null && speed != null ? { kind, towardDeg: toward, speedKt: speed } : undefined) : kind ? { kind } : undefined),
    [kind, toward, speed],
  );
  // Storm-relative velocity without a storm motion has nothing to show.
  const noMotion = kind === "srv" && !derive;
  const count = Math.min(frameCount, 6);
  const list = useVolumeList(site, count, until);
  const { volumes } = list;
  // Volumes from before 2008 don't say where the radar is.
  const where = getSite(site);
  const at = useMemo(() => (where ? { lat: where.lat, lon: where.lon } : undefined), [where]);
  const jobs = useMemo(() => {
    if (noMotion) return [];
    const what = { moment, angle: elev, scale: scaleId, dealias, ...(derive && { derive }) };
    return volumes.slice(-count).map(({ time, files }): { time: number; job: DecodeJob } => ({ time, job: "urls" in files ? liveJob({ kind: "l2chunks", urls: files.urls, ...what }) : { kind: "l2", url: files.url, site: at, ...what } }));
  }, [volumes, count, moment, elev, scaleId, at, dealias, derive, noMotion]);
  const realTime = jobs.some((j) => j.job.kind === "l2chunks");
  const { palette, scale } = useDecodedScale(scaleId);
  const { frames, marks, failed, cuts, elevation } = useDecodedFrames(jobs, scaleId, palette, basis);
  const elevations = useMemo(() => [...new Set(cuts.map((c) => Math.round(c * 10) / 10))].sort((a, b) => a - b), [cuts]);
  // Memoised like every other field of the feed: a new object each render would re-report it forever.
  const tilt = useMemo<ResolvedTilt | null>(() => (elevation != null ? { prefix: "N0", angle: elevation, code: moment } : null), [elevation, moment]);
  const allFailed = jobs.length > 0 && failed === jobs.length;
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt,
    elevations,
    source: realTime ? `NOAA Level II ${site}, real time` : `NOAA Level II ${site}`,
    loading: !noMotion && (list.isLoading || (jobs.length > 0 && !frames.length && !allFailed)),
    empty: noMotion || list.isError || (list.isSuccess && !jobs.length) || allFailed,
    note: noMotion
      ? "No storm motion yet: pick one in this panel's settings"
      : allFailed && kind === "tds" && peekError(jobs) === "This volume has no dual-pol data"
        ? "This volume has no dual-pol data"
        : allFailed && elevations.length
          ? "This tilt isn't in the radar's current scan pattern"
          : undefined,
    scale,
    decoded: true,
    of: `${site}|${product}|${elev}`,
    scaleId,
    dealias: moment === "VEL" && kind !== "nrot",
    marks,
  });
  return null;
}

type LayerSourceProps = Pick<SourceProps, "site" | "elev" | "frameCount" | "onFeed" | "until" | "srv"> & {
  /** Its Stormy code. */
  code: string;
  /** Where "from_place" measures from. */
  place?: { lat: number; lon: number } | null;
  /** The time on screen. */
  first?: (() => number) | null;
};

/** Someone's own radar layer (lib/pro/layers) as a pane's loop. */
export function LayerSource({ code, place, first, site, elev, frameCount, onFeed, until = null, srv = null }: LayerSourceProps) {
  const layer = useRadarLayer({ code, site, angle: elev, frameCount, until, motion: srv, place, first });
  const { frames, tilts: elevations, elevation, problem } = layer;
  const tilt = useMemo<ResolvedTilt | null>(() => (elevation != null ? { prefix: "N0", angle: elevation, code: "REF" } : null), [elevation]);
  const waits = layer.listing === "loading" || layer.waiting > 0;
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt,
    elevations: elevations as number[],
    source: layer.realTime ? `NOAA Level II ${site}, real time` : `NOAA Level II ${site}`,
    loading: waits && !frames.length,
    // A mistake in the code isn't missing data.
    empty: !waits && !frames.length && !layer.mistakes.length,
    note: problem ? PROBLEM_WORDS[problem] : undefined,
    decoded: true,
    layer,
  });
  return null;
}

/** The first decode error among a pane's jobs. */
function peekError(jobs: readonly { job: DecodeJob }[]): string | undefined {
  for (const j of jobs) {
    const e = peekDecoded(jobKey(j.job));
    if (e?.state === "error") return e.error;
  }
  return undefined;
}

type Trails = Awaited<ReturnType<typeof maxTrailSweeps>>;

/**
 * The loop as max value trails (lib/pro/nexrad/trail.ts) when `key` (what
 * the trail follows: site, product, tilt) is set: each frame shows the
 * highest value so far at every gate, worked out in a worker. Until it's
 * ready (and whenever `key` changes, which starts the trail over) the plain
 * frames show.
 */
export function useTrailFrames(frames: RadarFrame[], key: string | null, signed: boolean, scale: ValueScale | null | undefined): RadarFrame[] {
  const [done, setDone] = useState<{ id: string; frames: RadarFrame[] } | null>(null);
  const usable = !!key && !!scale && frames.length > 0 && frames.every((f) => f.sweep);
  const id = usable ? `${key}\n${signed}\n${frames.map((f) => f.id).join("\n")}` : "";
  // One trail at a time, and then the one for the newest frames: while a loop fills, its scans land faster than trails
  // are made, and the same workers open them. Another product doesn't wait for this one's, and one that's made already
  // for nothing.
  const [lane, setLane] = useState(() => ({ key, take: newestOnly<Trails>() }));
  if (lane.key !== key) setLane({ key, take: newestOnly<Trails>() });
  const { take } = lane;
  useEffect(() => {
    if (!id || !scale) return;
    let alive = true;
    const make = () => maxTrailSweeps(id, frames.map((f) => f.sweep!.sweep), signed, scale);
    void (hasTrail(id) ? make() : take(async () => (alive ? make() : null))).then((r) => {
      if (!alive || !r) return;
      setDone({ id, frames: frames.map((f, i) => ({ ...f, id: `${f.id}#max`, sweep: { sweep: r.sweeps[i]!, colors: r.colors[i]! } })) });
    });
    return () => {
      alive = false;
    };
  }, [id, frames, signed, scale, take]);
  return id && done?.id === id ? done.frames : frames;
}

function ServerSource({ product, frameCount, onFeed }: SourceProps) {
  const base = PRO_SERVER;
  const def = PRO_PRODUCTS[product];
  const id = def.kind === "server" ? def.serverId : "";
  const index = useQuery({
    queryKey: ["pro-server", base],
    queryFn: ({ signal }) => fetchServerIndex(base, signal),
    enabled: !!base,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
  });
  const p = index.data?.products[id];
  const frames = useMemo(() => (p ? serverFrames(base, id, p, frameCount) : []), [p, base, id, frameCount]);
  const scale = useMemo<ValueScale | null>(() => (p?.legend?.stops?.length ? { stops: p.legend.stops, unit: p.legend.unit, decimals: p.legend.decimals ?? 1 } : null), [p]);
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt: null,
    source: base ? (id.startsWith("goes") ? "NOAA GOES" : "NOAA MRMS") : "",
    loading: !!base && index.isLoading,
    empty: !base || index.isError || (index.isSuccess && !frames.length),
    note: index.isError ? "These pictures can't be loaded right now" : undefined,
    scale,
  });
  return null;
}

function MosaicSource({ site, frameCount, onFeed, until = null }: SourceProps) {
  // The panes follow one radar: its part of the country.
  const place = getSite(site);
  const loop = useRadarLoop({ site: null, product: "N0Q", over: place && { map: null, place }, frameCount, speed: 1, crossfade: false, autoplay: false, archiveEnd: until });
  const { frames } = loop.drawn;
  useReport(onFeed, {
    frames,
    family: "reflectivity",
    tilts: noTilts,
    tilt: null,
    source: loop.sourceLabel ? `NOAA ${loop.sourceLabel}` : "IEM national mosaic",
    loading: loop.isLoading && !frames.length,
    empty: !loop.isLoading && !frames.length,
  });
  return null;
}

function MrmsSource({ product, frameCount, onFeed }: SourceProps) {
  const layer = useMemo(() => mrmsLayer(product), [product]);
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void noaaTilesUsable().then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, []);
  // As the radar's loops (use-radar-loop).
  const minutes = Math.min(240, frameCount * 6 + 15);
  const times = useNoaaTimes(layer, minutes, ok !== false);
  const list = times.data?.times;
  const frames = useMemo(() => (ok && layer && list?.length ? noaaFrames(layer, list, frameCount, frameCount * 5 * 60_000) : []), [ok, layer, list, frameCount]);
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt: null,
    source: "NOAA MRMS",
    loading: ok === null || times.isLoading,
    empty: ok === false || times.isError || (!!ok && times.isSuccess && !frames.length),
  });
  return null;
}

/** Another country's radar composite: its newest scans (the loop clock time-matches them to the other panes). */
function IntlSource({ product, frameCount, onFeed }: SourceProps) {
  const def = PRO_PRODUCTS[product];
  const r = PRO_RADARS[def.kind === "intl" ? def.source : "eccc"];
  const [q] = useIntlTimes([r.id], Math.min(250, frameCount * r.stepMin + 20));
  const list = q?.data?.times;
  const tr = useT();
  const frames = useMemo(() => credited(r.id, (list ?? []).slice(-frameCount).map((t) => intlFrame(r, t)), tr), [list, frameCount, r, tr]);
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt: null,
    source: r.agency,
    loading: !q || q.isLoading,
    empty: !!q && (q.isError || (q.isSuccess && !frames.length)),
  });
  return null;
}

const NO_TIMES: number[] = [];

function SatelliteSource({ product, frameCount, basis, onFeed }: SourceProps) {
  const { sync } = usePro();
  // Beside a radar panel the pictures follow the radar's times. The panel that sets the loop's times itself doesn't
  // listen to them: it would answer its own answer for ever.
  const timeline = useProSync(sync, (s) => (basis ? NO_TIMES : s.timeline));
  // GOES-East or -West by where the view is, with hysteresis (lib/radar/satellite).
  const [sat, setSat] = useState(() => pickSatellite(sync.getState().camera.lng));
  useEffect(() => sync.subscribe((s) => setSat((prev) => pickSatellite(s.camera.lng, prev))), [sync]);
  // Refresh the newest slot every few minutes when nothing else moves the loop.
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  const ask = satelliteAsk(product, sat, timeline, frameCount, tick);
  const { have, known } = useSatelliteThere(ask?.layer ?? null, ask?.slots ?? NO_TIMES);
  const gibs = !!ask;
  // Through our check (lib/radar/goes-tile): a tile that isn't there yet fails and is asked for again.
  const frames = useMemo(() => satelliteFrames(product, sat, timeline, frameCount, tick, have).map((f) => (gibs && f.tileUrl ? { ...f, tileUrl: throughGoes(f.tileUrl, false) } : f)), [gibs, product, sat, timeline, frameCount, tick, have]);
  const def = PRO_PRODUCTS[product];
  const waits = !!ask && !frames.length && !known;
  useReport(onFeed, {
    frames,
    family: null,
    tilts: noTilts,
    tilt: null,
    source: def.kind === "nowcoast" ? "NOAA nowCOAST" : `GIBS GOES-${sat === "west" ? "West" : "East"}`,
    loading: waits,
    empty: !waits && !frames.length,
  });
  return null;
}

/**
 * Looking back before Level III's archive: a radar's reflectivity or velocity
 * from its Level II volume instead (desktop), at the tilt the panel picked.
 */
function VolumeTiltSource(props: SourceProps & { volume: "vol-ref" | "vol-vel" }) {
  const { onFeed, tilt, product, volume } = props;
  const def = PRO_PRODUCTS[product];
  const family = def.kind === "site" ? def.family : null;
  const tilts = useMemo(() => TILTS.map((x) => ({ ...x, code: "L2" })), []);
  const shown = tilts.find((x) => x.prefix === tilt) ?? tilts[0]!;
  const relay = useCallback((f: PaneFeed) => onFeed({ ...f, family, tilts, tilt: shown, elevations: undefined }), [onFeed, family, tilts, shown]);
  return <VolumeSource {...props} product={volume} elev={shown.angle} onFeed={relay} />;
}

/** A product with nothing at the archive's time: says why. */
function Unarchived({ note, onFeed }: SourceProps & { note: string }) {
  useReport(onFeed, { frames: noFrames, family: null, tilts: noTilts, tilt: null, source: "", loading: false, empty: true, note });
  return null;
}
const noFrames: RadarFrame[] = [];

/** Picks the loader for a product, or for the radar layer that's shown in its place; renders nothing. */
export function FrameSource({ layer, place, first, ...sourceProps }: SourceProps & { layer: ShownLayer | null } & Pick<LayerSourceProps, "place" | "first">) {
  const until = useAppStore((s) => s.archiveAt);
  const props = { ...sourceProps, until };
  const def = PRO_PRODUCTS[props.product];
  const note = until != null ? archiveNote(props.product, until) : null;
  // Keyed so switching products (or between live and the archive) starts from a clean loader.
  // Products this device can't show never reach here (see `shownProduct`).
  const when = until ?? "live";
  if (layer) return <LayerSource key={`layer-${layer.id}-${props.site}-${when}`} {...props} code={layer.code} place={place} first={first} />;
  if (note && def.kind === "site" && props.caps.volume && (def.family === "reflectivity" || def.family === "velocity")) {
    const volume = def.family === "velocity" ? "vol-vel" : "vol-ref";
    return <VolumeTiltSource key={`l2t-${props.product}-${props.site}-${when}`} {...props} volume={volume} />;
  }
  if (note) return <Unarchived key={`none-${props.product}`} {...props} note={note} />;
  if (def.kind === "l2") return <VolumeSource key={`l2-${props.product}-${props.site}-${when}`} {...props} />;
  if (l3CodeFor(props.product, props.tilt, until != null)) return <L3Source key={`l3-${props.product}-${props.site}-${props.tilt}-${when}`} {...props} />;
  if (def.kind === "site") return <SiteSource key={`site-${props.product}-${props.site}`} {...props} />;
  if (def.kind === "server") return <ServerSource key={`srv-${props.product}`} {...props} />;
  if (def.kind === "mosaic") return <MosaicSource key={`mosaic-${when}`} {...props} />;
  if (def.kind === "mrms") return <MrmsSource key={`mrms-${props.product}`} {...props} />;
  if (def.kind === "intl") return <IntlSource key={`intl-${props.product}`} {...props} />;
  return <SatelliteSource key={`sat-${props.product}`} {...props} />;
}
