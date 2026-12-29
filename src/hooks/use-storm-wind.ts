"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { destination, type LatLon } from "@/lib/geo";
import { isMetered } from "@/lib/metered";
import { finishedVolumes, volumeName, type Level2Volume, type VolumeFiles } from "@/lib/pro/nexrad/aws";
import { decodeParts, decodeVolume, scanPattern } from "@/lib/pro/nexrad/client";
import { isSlowPattern } from "@/lib/pro/nexrad/slow-patterns";
import type { Sweep } from "@/lib/pro/nexrad/sweep";
import type { Motion } from "@/lib/pro/storm-tools";
import { drawnFor, followed, isClear, motionFromEcho, type Found, type StormMotion } from "@/lib/pro/wind/motion";
import { choosePair, isPair, windPairs, type NoWind, type WindPair } from "@/lib/pro/wind/radars";
import type { StormWind, WindShells } from "@/lib/pro/wind/storm-wind";
import { windOffThread, windShellsOffThread } from "@/lib/pro/wind/wind-client";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";

/** The echo on screen, which the wind has to go with. */
export interface ShownEcho {
  files: VolumeFiles;
  /** Reflectivity, lowest tilt first. */
  sweeps: Sweep[];
}

export interface WindRadarShown {
  icao: string;
  km: number;
  /** When its volume started, epoch ms. */
  time: number;
}

export type StormWindState =
  | { state: "off" }
  | { state: "no"; no: NoWind }
  /** On a connection that may cost money: so much has to be loaded. */
  | { state: "ask"; bytes: number; load: () => void }
  | { state: "loading"; bytes: number | null; radars: WindRadarShown[] }
  | { state: "solving"; radars: WindRadarShown[] }
  | { state: "failed"; again: () => void }
  | { state: "ready"; wind: StormWind; shells: WindShells | null; radars: WindRadarShown[]; motion: StormMotion; /** The motion can be taken out of the arrows: its echo tells it clearly, or somebody drew it. */ clear: boolean; coarse: boolean };

/** So many pairs are looked at: the best, and others in case one of its radars is down. */
const PAIRS = 3;
/** The storm's motion comes from the volume before, at least and at most so many minutes earlier; whether it's clear, from the one before that. */
const EARLIER = { least: 4, most: 20 };
/** With more minutes between them, one radar's volumes only tell it together with the other's. */
const LONE_MIN = 8;
/** A radar's volumes are listed this far back (minutes), and after the time looked back at: its nearest one may have started a bit later. */
const LISTED_MIN = 45;
const AFTER_MIN = 4;
/** Half a volume, for when its middle is (seconds). */
const HALF_VOLUME_S = 150;
/** The lowest tilt is about so much of a file. */
const LOWEST_TILT = 1 / 8;

const siteOf = (icao: string) => {
  const s = SITES_WITH_HEIGHT.find((x) => x[0] === icao)!;
  return { lat: s[3], lon: s[4], heightM: s[5] };
};
const KEPT = { staleTime: Infinity, gcTime: 30_000, retry: 1 } as const;

/** When the middle of a volume was scanned, from its radials' own times. */
function middleOf(sweeps: readonly Sweep[]): number {
  const times = sweeps.map((s) => s.time + (s.seconds?.[s.nRadials >> 1] ?? HALF_VOLUME_S) * 1000);
  return times.reduce((a, b) => a + b, 0) / times.length;
}

/**
 * The wind inside the storm at `point`, from two radars. Nothing is loaded
 * while it's off. `known`: the storm's motion from elsewhere (cells, a
 * warning), for when its echo doesn't tell; `marked`: one the person drew,
 * which counts first if it's from this storm.
 */
export function useStormWind({ on, point, echo, until, ms, marked: drawn, known }: { on: boolean; point: LatLon | null; echo: ShownEcho | null; until: number | null; ms: number; marked: Motion | null; known: StormMotion | null }): StormWindState {
  const [allowed, setAllowed] = useState<string | null>(null);
  const pairs = useMemo(() => (on && point ? windPairs(point) : null), [on, point]);
  const found = useMemo(() => (Array.isArray(pairs) ? pairs.slice(0, PAIRS) : []), [pairs]);
  const at = echo?.sweeps.length ? middleOf(echo.sweeps) : null;
  const marked = useMemo(() => (point && at != null ? drawnFor(drawn, point, at) : null), [drawn, point, at]);

  const icaos = useMemo(() => [...new Set(found.flatMap((p) => p.radars.map((r) => r.icao)))].sort(), [found]);
  const lists = useQueries({
    queries: icaos.map((icao) => ({
      queryKey: ["wind-list", icao, until],
      queryFn: ({ signal }: { signal: AbortSignal }) => finishedVolumes(icao, LISTED_MIN + AFTER_MIN, until == null ? null : until + AFTER_MIN * 60_000, signal),
      refetchInterval: until != null ? (false as const) : 60_000,
      staleTime: until != null ? Infinity : 30_000,
      retry: 1,
    })),
  });
  const listed = lists.every((l) => l.isSuccess || l.isError);
  const listsKey = lists.map((l) => l.dataUpdatedAt).join();

  // Each radar's volume nearest in time to the echo on screen.
  const nearest = useMemo(() => {
    const middle = (v: Level2Volume) => Math.abs(v.time + HALF_VOLUME_S * 1000 - at!);
    return new Map(at == null || !listed ? [] : icaos.map((icao, i) => [icao, (lists[i]!.data ?? []).reduce<Level2Volume | null>((a, b) => (a && middle(a) <= middle(b) ? a : b), null)] as const));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icaos, at, listed, listsKey]);
  // How they scan, from each volume's first record: some ten kilobytes, before the rest is loaded for nothing.
  const patterns = useQueries({
    queries: icaos.map((icao) => {
      const v = nearest.get(icao);
      return { queryKey: ["wind-pattern", v ? volumeName(v.files) : icao], queryFn: () => scanPattern(v!.files), enabled: !!v && (allowed != null || !isMetered()), ...KEPT };
    }),
  });
  const slow = icaos.filter((_, i) => isSlowPattern(patterns[i]!.data ?? null)).join();

  const chosen = useMemo((): { no: NoWind } | { no: null; pair: WindPair; volumes: [Level2Volume, Level2Volume]; earlier: Level2Volume[][] } | null => {
    if (!found.length || at == null || !listed) return null;
    const when = (icao: string) => {
      const v = nearest.get(icao);
      return v ? v.time + HALF_VOLUME_S * 1000 : null;
    };
    const pair = choosePair(found, at, when, (icao) => slow.split(",").includes(icao));
    if (!isPair(pair)) return { no: pair };
    const volumes = pair.radars.map((r) => nearest.get(r.icao)!) as [Level2Volume, Level2Volume];
    // Of each radar the volume before, and the one before that.
    const earlier = volumes.map((now, i) => {
      const list = lists[icaos.indexOf(pair.radars[i]!.icao)]!.data ?? [];
      const before = (v: Level2Volume) => list.filter((x) => v.time - x.time >= EARLIER.least * 60_000 && v.time - x.time <= EARLIER.most * 60_000).at(-1);
      const one = before(now);
      const two = one && before(one);
      return [one, two].filter((v) => !!v);
    });
    return { no: null, pair, volumes, earlier };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, icaos, at, listed, listsKey, nearest, slow]);

  const use = chosen && !chosen.no ? chosen : null;
  const shown = echo ? volumeName(echo.files) : "";
  // Where the storm was before, from each radar that has a volume from then. A motion that somebody marked needs no looking.
  const earlier = use && !marked ? use.earlier.flatMap(([before, older], i) => (before ? [{ before, older, i }] : [])) : [];
  const bytes = use ? use.volumes.reduce((n, v) => n + (volumeName(v.files) === shown ? 0 : v.bytes), 0) + earlier.reduce((n, { before, older }) => n + (before.bytes + (older?.bytes ?? 0)) * LOWEST_TILT, 0) : 0;
  const names = use ? use.volumes.map((v) => volumeName(v.files)).join("|") : "";
  const wait = !!use && bytes > 0 && allowed !== names && isMetered();
  // A volume that couldn't be asked is tried as a whole: that says what's wrong with it.
  const scanned = !!use && use.pair.radars.every(({ icao }) => ((q) => q.isSuccess || q.isError)(patterns[icaos.indexOf(icao)]!));
  const go = scanned && !wait;

  const parts = useQueries({
    queries: (use && go ? use.volumes : []).flatMap((v, i) =>
      (["REF", "VEL"] as const).map((moment) => ({
        // The same as the panel's own, so what it has isn't asked for twice.
        queryKey: [moment === "REF" ? "vol3d" : "vol3d-vel", volumeName(v.files)],
        queryFn: () => decodeVolume(v.files, moment, siteOf(use!.pair.radars[i]!.icao), undefined, moment === "REF" ? "VEL" : undefined),
        ...KEPT,
      })),
    ),
  });
  const tracked = useQueries({
    queries: (use && go ? earlier : []).map(({ i, before, older }) => {
      const lowest = parts[2 * i]?.data?.sweeps[0];
      return {
        queryKey: ["wind-motion", volumeName(use!.volumes[i]!.files), volumeName(before.files), older ? volumeName(older.files) : "", point?.lat, point?.lon],
        queryFn: async (): Promise<{ now: StormMotion | null; was: StormMotion | null }> => {
          const tilt = (v: Level2Volume) => decodeParts(v.files, lowest!.elevation, ["REF"], siteOf(use!.pair.radars[i]!.icao));
          const [r, r2] = await Promise.all([tilt(before), older ? tilt(older).catch(() => null) : null]);
          if (!r.ok) throw new Error(r.error);
          const now = r.cut && motionFromEcho(lowest!, r.cut.REF, point!);
          if (!now || !r2?.ok || !r2.cut) return { now, was: null };
          // Where the storm was then.
          const km = (Math.hypot(now.east, now.north) * (lowest!.time - r.cut!.REF.time)) / 1e6;
          const there = destination(point!, (Math.atan2(-now.east, -now.north) * 180) / Math.PI, km);
          return { now, was: motionFromEcho(r.cut!.REF, r2.cut.REF, there) };
        },
        enabled: !!lowest,
        ...KEPT,
      };
    }),
  });
  const motionKnown = !!marked || tracked.every((q) => q.isSuccess || q.isError);
  const own = earlier.map(({ i, before }, k) => ({ i, motion: tracked[k]?.data?.now ?? null, long: use!.volumes[i]!.time - before.time > LONE_MIN * 60_000 })).filter((x) => x.motion);
  const by = (radar: number) => own.find((x) => x.i === radar && (own.length === 2 || !x.long))?.motion ?? null;
  const motion = marked ?? (motionKnown ? followed(by(0), by(1), known) : null);
  const both = (step: "now" | "was"): Found => {
    const of = (radar: number) => tracked[earlier.findIndex((x) => x.i === radar)]?.data?.[step] ?? null;
    return [of(0), of(1)];
  };
  const clear = !!marked || isClear(both("now"), both("was"));

  const loaded = go && parts.length === 4 && parts.every((p) => p.data);
  const windKey = [names, point?.lat, point?.lon, at, motion && `${motion.east.toFixed(1)},${motion.north.toFixed(1)}`];
  const wind = useQuery({
    queryKey: ["storm-wind", ...windKey],
    queryFn: () => {
      const sweeps = parts.map((p) => p.data!.sweeps);
      const [a, b] = use!.volumes.map((v, i) => ({ ref: `${volumeName(v.files)}|REF`, vel: `${volumeName(v.files)}|VEL`, r: use!.pair.radars[i]! }));
      const radar = (x: NonNullable<typeof a>) => ({ lat: x.r.lat, lon: x.r.lon, km: x.r.km, vel: x.vel, ref: x.ref });
      return windOffThread(
        [a!, b!].flatMap((x, i) => [{ key: x.ref, sweeps: sweeps[2 * i]! }, { key: x.vel, sweeps: sweeps[2 * i + 1]! }]),
        { frame: { center: point!, groundKm: Math.min(sweeps[0]![0]!.heightM, sweeps[2]![0]!.heightM) / 1000, at: at!, motion: motion! }, radars: [radar(a!), radar(b!)], coarse: use!.pair.coarse },
      );
    },
    enabled: loaded && !!motion && at != null && !!point,
    networkMode: "always",
    ...KEPT,
    retry: 0,
  });
  const shells = useQuery({
    queryKey: ["storm-wind-shells", ...windKey, ms],
    queryFn: () => windShellsOffThread(wind.data!, ms),
    enabled: !!wind.data,
    networkMode: "always",
    ...KEPT,
    retry: 0,
    // The ones before stay up while another speed's are made.
    placeholderData: (before, query) => (query && JSON.stringify(query.queryKey.slice(1, -1)) === JSON.stringify(windKey) ? before : undefined),
  });

  if (!on || !point) return { state: "off" };
  if (pairs && !Array.isArray(pairs)) return { state: "no", no: pairs };
  // A list that couldn't be loaded isn't an empty one: that radar may well have a volume.
  const unlisted = lists.filter((l) => l.isError && !l.data);
  if (chosen?.no && unlisted.length) return { state: "failed", again: () => unlisted.forEach((l) => void l.refetch()) };
  if (chosen?.no) return { state: "no", no: chosen.no };
  if (!use) return { state: "loading", bytes: null, radars: [] };
  if (wait) return { state: "ask", bytes, load: () => setAllowed(names) };
  const radars = use.pair.radars.map((r, i): WindRadarShown => ({ icao: r.icao, km: r.km, time: use.volumes[i]!.time }));
  const broken = [...parts, wind].filter((q) => q.isError);
  if (broken.length) return { state: "failed", again: () => broken.forEach((q) => void q.refetch()) };
  if (!loaded || !motionKnown) return { state: "loading", bytes, radars };
  if (!motion) return { state: "no", no: { why: "no-motion", radars: use.pair.radars } };
  if (wind.data === null) return { state: "no", no: { why: "little-echo", radars: use.pair.radars } };
  if (!wind.data) return { state: "solving", radars };
  return { state: "ready", wind: wind.data, shells: shells.data ?? null, radars, motion, clear, coarse: use.pair.coarse };
}
