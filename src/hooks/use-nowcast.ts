"use client";

import { useEffect, useMemo, useState } from "react";
import { seenWell } from "@/lib/radar/areas";
import type { RadarFrame } from "@/lib/radar/frames";
import { intlRadarsInView } from "@/lib/radar/intl";
import { gridCorners, motionPair, NOWCAST_LEADS, viewGrid, type NowcastGap, type NowcastLayer, type NowcastSource } from "@/lib/radar/nowcast-view";
import { nowcastSupported, runNowcast } from "@/lib/radar/nowcast-client";

/** The subset of maplibregl.Map future radar needs. */
export interface NowcastMap {
  getBounds(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
  getZoom(): number;
  on(type: "moveend", listener: () => void): unknown;
  off(type: "moveend", listener: () => void): unknown;
}

export interface NowcastView {
  /** [west, south, east, north] in degrees. */
  bounds: [number, number, number, number];
  zoom: number;
}

/** Whether the map moved enough to extrapolate again: ¾ of a zoom level, or the centre a quarter of the view away. */
export function viewMoved(prev: NowcastView | null, next: NowcastView): boolean {
  if (!prev) return true;
  if (Math.abs(prev.zoom - next.zoom) >= 0.75) return true;
  const [w, s, e, n] = prev.bounds;
  const [w2, s2, e2, n2] = next.bounds;
  return Math.abs((w + e - w2 - e2) / 2) > (e - w) / 4 || Math.abs((s + n - s2 - n2) / 2) > (n - s) / 4;
}

const sourceOf = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });

/** What a missing estimate means for the middle of the map: "no rain" says nothing where no radar looks. */
export function gapAt(gap: NowcastGap | null, [w, s, e, n]: NowcastView["bounds"]): NowcastGap | null {
  if (gap !== "dry" && gap !== "few") return gap;
  const [lat, lon] = [(s + n) / 2, (w + e) / 2];
  return seenWell({ lat, lon }) || intlRadarsInView([lon, lat, lon, lat]).length ? gap : "blind";
}

/** Short stable tag for a view, for frame ids. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Another radar on the map beside the loop's own. No `frames`: none of its scans could be had; null: they're still being asked for. */
export interface NowcastBeside {
  id: string;
  frames: readonly RadarFrame[] | null;
}

export interface NowcastResult {
  frames: RadarFrame[];
  /** Why there are none; null while there are, and while they're being worked out. */
  gap: NowcastGap | null;
  /** The radars on the map that aren't in them. */
  without: readonly string[];
}

/** Older than this beside the loop's newest scan, another radar's rain is anyone's guess. */
const MAX_BEHIND_MS = 25 * 60_000;

/**
 * What to work out: the loop's own scans first (`leads`: the loop has radar on this map, not only times to go by),
 * then the other radars', each as old as it is.
 */
export function nowcastLayers(live: readonly RadarFrame[], beside: readonly NowcastBeside[], leads: boolean): { layers: (NowcastLayer & { key: string })[]; without: string[] } {
  // Tile scans only (decoded Pro images have no template to fetch).
  const tiles = (frames: readonly RadarFrame[]) => frames.filter((f) => !f.image && f.tileUrl);
  const newest = live.at(-1)?.time;
  const layers: (NowcastLayer & { key: string })[] = [];
  const without: string[] = [];
  if (newest == null) return { layers, without };
  for (const { id, frames } of [...(leads ? [{ id: "loop", frames: live }] : []), ...beside]) {
    if (!frames) continue;
    const pair = motionPair(tiles(frames));
    const behind = pair ? newest - pair[1].time : Infinity;
    if (!pair || behind > MAX_BEHIND_MS) {
      without.push(id);
      continue;
    }
    const [older, newer] = pair;
    layers.push({ id, key: `${older.id}|${newer.id}`, older: sourceOf(older), newer: sourceOf(newer), gapMin: (newer.time - older.time) / 60_000, behindMin: Math.max(0, behind / 60_000) });
  }
  return { layers, without };
}

const NOTHING: NowcastResult = { frames: [], gap: null, without: [] };
const UNSUPPORTED: NowcastResult = { ...NOTHING, gap: "none" };

/**
 * Future radar for a loop: the newest scan carried 10 … 60 minutes ahead
 * along the motion measured between it and a scan ~15 minutes earlier, over
 * the map's current view (lib/radar/nowcast.ts), together with the other
 * radars on the map. Recomputed for each new scan and when the view moves
 * substantially; the previous frames stay up until the new ones are ready.
 * When there's nothing to go by it says why (`gap`).
 */
export function useNowcast(live: readonly RadarFrame[], map: NowcastMap | null, enabled: boolean, beside: readonly NowcastBeside[], leads: boolean): NowcastResult {
  const wanted = enabled && !!map;
  const on = wanted && nowcastSupported();
  const [view, setView] = useState<NowcastView | null>(null);
  const [result, setResult] = useState<(NowcastResult & { key: string }) | null>(null);

  // Follow the view, settled for a moment after each move.
  useEffect(() => {
    if (!on || !map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const b = map.getBounds();
      const next: NowcastView = { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom() };
      setView((prev) => (viewMoved(prev, next) ? next : prev));
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(update, 800);
    };
    timer = setTimeout(update, 0);
    map.on("moveend", settle);
    return () => {
      clearTimeout(timer);
      map.off("moveend", settle);
    };
  }, [on, map]);

  const { layers, without } = useMemo(() => nowcastLayers(on ? live : [], beside, leads), [on, live, beside, leads]);
  const newest = live.at(-1);
  const viewKey = view ? view.bounds.map((v) => v.toFixed(3)).join(",") : null;
  const key = newest && layers.length && viewKey ? `${newest.id}/${layers.map((l) => l.key).join("/")}|${viewKey}` : null;

  useEffect(() => {
    if (!newest || !view || !key || result?.key === key) return;
    const grid = viewGrid(view.bounds);
    const job = runNowcast({ layers: layers.map(({ id, older, newer, gapMin, behindMin }) => ({ id, older, newer, gapMin, behindMin })), grid, leads: NOWCAST_LEADS });
    let alive = true;
    void job.promise.then((res) => {
      if (!alive) return;
      if (!res.ok) {
        // Nothing to extrapolate for this scan and view: don't keep asking.
        setResult({ key, frames: [], gap: gapAt(res.gap ?? null, view.bounds), without: [] });
        return;
      }
      const coordinates = gridCorners(grid);
      const tag = hash(key);
      setResult({
        key,
        gap: null,
        without: res.without,
        frames: res.frames.map(({ lead, image }) => ({
          id: `nowcast-${newest.id}-${tag}-${lead}`,
          time: newest.time + lead * 60_000,
          tileUrl: "",
          maxzoom: newest.maxzoom,
          forecast: true,
          nowcast: true,
          leadMinutes: lead,
          image: { url: URL.createObjectURL(image), coordinates },
        })),
      });
    });
    return () => {
      alive = false;
      job.cancel();
    };
  }, [newest, layers, view, key, result?.key]);

  // A set's images are freed once the next one has replaced it on the map.
  useEffect(() => {
    const urls = result?.frames.map((f) => f.image!.url) ?? [];
    return () => {
      if (urls.length) setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 5_000);
    };
  }, [result]);

  return useMemo(() => {
    if (wanted && !on) return UNSUPPORTED;
    if (!on || !live.length) return NOTHING;
    // Radars on the map, and nothing of theirs that could be carried on: not a dry map.
    if (!layers.length) return beside.some((b) => !b.frames) ? NOTHING : { ...UNSUPPORTED, without };
    return result ? { frames: result.frames, gap: result.gap, without: [...without, ...result.without] } : NOTHING;
  }, [wanted, on, live, beside, layers, without, result]);
}
