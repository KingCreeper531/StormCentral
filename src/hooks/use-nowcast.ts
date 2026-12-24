"use client";

import { useEffect, useMemo, useState } from "react";
import type { RadarFrame } from "@/lib/radar/frames";
import { gridCorners, gridOnTiles, mapTileZoom, motionPair, NOWCAST_LEADS, pictureCovers, viewGrid, type Grid, type NowcastSource } from "@/lib/radar/nowcast-view";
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

const gridOf = (v: NowcastView): Grid => (v.tilted ? viewGrid(v.bounds) : gridOnTiles(v.bounds, v.zoom));

/** Whether the map moved enough to extrapolate again: ¾ of a zoom level, or to where the pictures there are don't reach. */
export const viewMoved = (prev: NowcastView | null, next: NowcastView): boolean =>
  !prev || Math.abs(prev.zoom - next.zoom) >= 0.75 || !pictureCovers(gridCorners(gridOf(prev)), next.bounds);

const sourceOf = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });

/**
 * Future radar for a loop: the newest scan carried 10 … 60 minutes ahead
 * along the motion measured between it and a scan ~15 minutes earlier, over
 * the map's current view (lib/radar/nowcast.ts). Recomputed for each new scan
 * and when the view moves substantially, once it has stopped; the previous
 * frames stay up until the new ones are ready, and for the same scan they're
 * the same frames with other pictures. Empty while off, unsupported, or when there's
 * nothing to extrapolate. `coming`: the first ones are being worked out.
 */
export function useNowcast(live: readonly RadarFrame[], map: NowcastMap | null, enabled: boolean): { frames: RadarFrame[]; coming: boolean } {
  const on = enabled && !!map && nowcastSupported();
  const [view, setView] = useState<NowcastView | null>(null);
  const [result, setResult] = useState<{ key: string; frames: RadarFrame[] } | null>(null);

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

  // Tile scans only (decoded Pro images have no template to fetch).
  const pair = useMemo(() => (on ? motionPair(live.filter((f) => !f.image && f.tileUrl)) : null), [on, live]);
  const viewKey = view ? view.bounds.map((v) => v.toFixed(3)).join(",") : null;
  const key = pair && viewKey ? `${pair[0].id}|${pair[1].id}|${viewKey}` : null;

  useEffect(() => {
    if (!pair || !view || !key || result?.key === key) return;
    const [older, newer] = pair;
    const grid = gridOf(view);
    const job = runNowcast({ older: sourceOf(older), newer: sourceOf(newer), gapMin: (newer.time - older.time) / 60_000, grid, tilesAt: view.tilted ? null : mapTileZoom(view.zoom), leads: NOWCAST_LEADS });
    let alive = true;
    void job.promise.then((res) => {
      if (!alive) return;
      if (!res.ok) {
        // Nothing to extrapolate for this scan and view: don't keep asking.
        setResult({ key, frames: [] });
        return;
      }
      const coordinates = gridCorners(grid);
      setResult({
        key,
        frames: res.frames.map(({ lead, image }) => ({
          id: `nowcast-${newer.id}-${lead}`,
          time: newer.time + lead * 60_000,
          tileUrl: "",
          maxzoom: newer.maxzoom,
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
  }, [pair, view, key, result?.key]);

  // A set's images are freed once the next one has replaced it on the map.
  useEffect(() => {
    const urls = result?.frames.map((f) => f.image!.url) ?? [];
    return () => {
      if (urls.length) setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 5_000);
    };
  }, [result]);

  const frames = useMemo(() => (on && result ? result.frames : []), [on, result]);
  return { frames, coming: on && !!pair && !result };
}
