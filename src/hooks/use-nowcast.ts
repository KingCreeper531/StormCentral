"use client";

import { useEffect, useMemo, useState } from "react";
import { seenWell, type MosaicAreaId } from "@/lib/radar/areas";
import type { RadarFrame } from "@/lib/radar/frames";
import { intlRadarsInView, isIntlRadarId, type IntlRadarId } from "@/lib/radar/intl";
import { gridCorners, mapTileZoom, motionPair, NOWCAST_LEADS, pictureCovers, viewGrid, type Eye, type NowcastGap, type NowcastLayer, type NowcastSource } from "@/lib/radar/nowcast-view";
import { nowcastSupported, runNowcast } from "@/lib/radar/nowcast-client";

/** The subset of maplibregl.Map future radar needs. */
export interface NowcastMap {
  getBounds(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
  getZoom(): number;
  getPitch?(): number;
  on(type: "movestart" | "move" | "moveend", listener: () => void): unknown;
  off(type: "movestart" | "move" | "moveend", listener: () => void): unknown;
}

export interface NowcastView {
  /** [west, south, east, north] in degrees. */
  bounds: [number, number, number, number];
  zoom: number;
  /** A tilted map: it shows tiles of several zooms, and the bounds go far back. */
  tilted?: boolean;
}

/** What the map shows. */
export function viewOf(map: NowcastMap): NowcastView {
  const b = map.getBounds();
  return { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom(), tilted: (map.getPitch?.() ?? 0) > 1 };
}

/**
 * Whether the map moved enough to extrapolate again: ¾ of a zoom level, to where the pictures there are don't reach, or to
 * where it shows tiles of another zoom (mapTileZoom). Those are the ones it has: the old ones would be loaded with every scan for the estimate alone.
 */
export const viewMoved = (prev: NowcastView | null, next: NowcastView): boolean =>
  !prev || Math.abs(prev.zoom - next.zoom) >= 0.75 || !!(Math.round(prev.zoom) - Math.round(next.zoom)) || !pictureCovers(gridCorners(viewGrid(prev.bounds)), next.bounds);

/** The middle of a view, as a view of its own. */
const middleOf = ([w, s, e, n]: NowcastView["bounds"]): NowcastView["bounds"] => [(w + e) / 2, (s + n) / 2, (w + e) / 2, (s + n) / 2];

/** What a missing estimate means for the middle of the map: "no rain" says nothing where no radar looks. */
export function gapAt(gap: NowcastGap | null, bounds: NowcastView["bounds"]): NowcastGap | null {
  if (gap !== "dry" && gap !== "few") return gap;
  const middle = middleOf(bounds);
  return seenWell({ lat: middle[1], lon: middle[0] }) || intlRadarsInView(middle).length ? gap : "blind";
}

const sourceOf = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });

/** Another radar on the map beside the loop's own. No `frames`: none of its scans could be had; null: they're still being asked for. */
export interface NowcastBeside {
  id: MosaicAreaId | IntlRadarId;
  frames: readonly RadarFrame[] | null;
}

export interface NowcastResult {
  frames: RadarFrame[];
  /** Why there are none; null while there are, and while they're being worked out. */
  gap: NowcastGap | null;
  /** The radars on the map that aren't in them. */
  without: readonly string[];
  /** The first ones are being worked out. */
  coming: boolean;
}

/** An estimate that couldn't be worked out is tried again after this long: the next scan can be minutes away. Each time it takes twice as long, so that nobody presses a server in trouble. */
const AGAIN_MS = 20_000;

/** Older than this beside the loop's newest scan, another radar's rain is anyone's guess. */
const MAX_BEHIND_MS = 25 * 60_000;

/**
 * What to work out: the loop's own scans first (`sees`: what its radar sees; null when it has only times to go by),
 * then the other radars', each as old as it is.
 */
export function nowcastLayers(live: readonly RadarFrame[], beside: readonly NowcastBeside[], sees: Eye | null): { layers: (NowcastLayer & { key: string })[]; without: string[] } {
  // Tile scans only (decoded Pro images have no template to fetch).
  const tiles = (frames: readonly RadarFrame[]) => frames.filter((f) => !f.image && f.tileUrl);
  const newest = live.at(-1)?.time;
  const layers: (NowcastLayer & { key: string })[] = [];
  const without: string[] = [];
  if (newest == null) return { layers, without };
  const others = beside.map(({ id, frames }) => ({ id, frames, eye: isIntlRadarId(id) ? { abroad: id } : { area: id } }));
  for (const { id, frames, eye } of [...(sees ? [{ id: "loop", frames: live, eye: sees }] : []), ...others]) {
    if (!frames) continue;
    const pair = motionPair(tiles(frames));
    const behind = pair ? newest - pair[1].time : Infinity;
    if (!pair || behind > MAX_BEHIND_MS) {
      without.push(id);
      continue;
    }
    const [older, newer] = pair;
    layers.push({ id, sees: eye, key: `${older.id}|${newer.id}`, older: sourceOf(older), newer: sourceOf(newer), gapMin: (newer.time - older.time) / 60_000, behindMin: Math.max(0, behind / 60_000) });
  }
  return { layers, without };
}

const NOTHING: NowcastResult = { frames: [], gap: null, without: [], coming: false };
const COMING: NowcastResult = { ...NOTHING, coming: true };
const UNSUPPORTED: NowcastResult = { ...NOTHING, gap: "none" };

/**
 * Future radar for a loop: the newest scan carried 10 … 60 minutes ahead
 * along the motion measured between it and a scan ~15 minutes earlier, over
 * the map's current view (lib/radar/nowcast.ts), with what's near enough
 * around it to get there, together with the other radars on the map. Recomputed for each new scan and when the view moves
 * substantially, once it has stopped; the previous frames stay up until the
 * new ones are ready, as long as they reach the middle of the map, and for the same scan they're the same frames with other
 * pictures. When there's nothing to go by it says why (`gap`).
 */
export function useNowcast(live: readonly RadarFrame[], map: NowcastMap | null, enabled: boolean, beside: readonly NowcastBeside[], sees: Eye | null): NowcastResult {
  const wanted = enabled && !!map;
  const on = wanted && nowcastSupported();
  const [view, setView] = useState<NowcastView | null>(null);
  const [result, setResult] = useState<(Omit<NowcastResult, "coming"> & { key: string; bounds: NowcastView["bounds"] }) | null>(null);

  // Follow the view, settled for a moment after each move.
  useEffect(() => {
    if (!on || !map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const next = viewOf(map);
      setView((prev) => (viewMoved(prev, next) ? next : prev));
    };
    const wait = () => clearTimeout(timer);
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(update, 800);
    };
    timer = setTimeout(update, 0);
    map.on("movestart", wait);
    map.on("moveend", settle);
    return () => {
      clearTimeout(timer);
      map.off("movestart", wait);
      map.off("moveend", settle);
    };
  }, [on, map]);

  const { layers, without } = useMemo(() => nowcastLayers(on ? live : [], beside, sees), [on, live, beside, sees]);
  const newest = live.at(-1);
  const viewKey = view ? view.bounds.map((v) => v.toFixed(3)).join(",") : null;
  const of = newest && layers.length && viewKey ? `${newest.id}/${layers.map((l) => l.key).join("/")}|${viewKey}` : null;
  // How often these scans have been tried again for this view: others start anew.
  const [again, setAgain] = useState<{ of: string | null; n: number }>({ of: null, n: 0 });
  const tries = again.of === of ? again.n : 0;
  const key = of && `${of}|${tries}`;
  const failed = result?.gap === "failed" && result.key === key;
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setAgain({ of, n: tries + 1 }), AGAIN_MS * 2 ** tries);
    return () => clearTimeout(timer);
  }, [failed, of, tries]);

  useEffect(() => {
    if (!newest || !view || !key || result?.key === key) return;
    const grid = viewGrid(view.bounds);
    const job = runNowcast({ layers: layers.map(({ id, sees, older, newer, gapMin, behindMin }) => ({ id, sees, older, newer, gapMin, behindMin })), grid, view: view.bounds, tilesAt: view.tilted ? null : mapTileZoom(view.zoom), leads: NOWCAST_LEADS });
    let alive = true;
    void job.promise.then((res) => {
      if (!alive) return;
      if (!res.ok) {
        // Nothing to extrapolate for this scan and view: don't keep asking.
        setResult({ key, bounds: view.bounds, frames: [], gap: gapAt(res.gap ?? null, view.bounds), without: [] });
        return;
      }
      const coordinates = gridCorners(grid);
      setResult({
        key,
        bounds: view.bounds,
        gap: null,
        without: res.without,
        frames: res.frames.map(({ lead, image, unknown }) => ({
          id: `nowcast-${newest.id}-${lead}`,
          time: newest.time + lead * 60_000,
          tileUrl: "",
          maxzoom: newest.maxzoom,
          forecast: true,
          nowcast: true,
          leadMinutes: lead,
          unknown,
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

  // The map is somewhere else now: there the last pictures are empty, and a storm would look like dry weather.
  const elsewhere = !!result && !!view && result.key !== key && !pictureCovers(gridCorners(viewGrid(result.bounds)), middleOf(view.bounds));

  return useMemo(() => {
    if (wanted && !on) return UNSUPPORTED;
    if (!on || !live.length) return NOTHING;
    // Radars on the map, and nothing of theirs that could be carried on: not a dry map.
    if (!layers.length) return beside.some((b) => !b.frames) ? COMING : { ...UNSUPPORTED, without };
    if (!result || elsewhere) return COMING;
    // The worker has only heard of the radars it was given. While another is missing nobody knows that it's dry.
    const unsure = result.gap === "dry" || result.gap === "few";
    if (unsure && beside.some((b) => !b.frames)) return COMING;
    return { frames: result.frames, gap: unsure && without.length ? "failed" : result.gap, without: [...without, ...result.without], coming: false };
  }, [wanted, on, live, beside, layers, without, result, elsewhere]);
}
