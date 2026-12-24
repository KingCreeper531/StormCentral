"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { LayerView, type LayerFrame, type LayerState } from "@/lib/pro/layers/client";
import type { LayerPicture } from "@/lib/pro/layers/model";
import type { SrvMotion } from "@/lib/pro/nexrad/srv";
import { frameAt } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { getSite } from "@/lib/radar/site-utils";
import { useVolumeList } from "./use-volume-list";

/** The longest loop: each scan stays with the layer worker, a few megabytes for each thing the layer reads. */
export const MAX_LAYER_FRAMES = 10;

export interface LayerLoop extends Omit<LayerState, "frames"> {
  /** For the map, like any decoded radar's. */
  frames: RadarFrame[];
  /** The pictures behind them: counts, notes, and what's under the cursor (`layerAt`). By the frame's id. */
  pictures: ReadonlyMap<string, LayerFrame>;
  /** The tilt that's shown, degrees. */
  elevation: number | null;
  /** The list of scans: on its way, here, or not to be had right now (what was there before still shows). */
  listing: "loading" | "ready" | "failed";
  /** The newest one comes from the radar while it scans. */
  realTime: boolean;
}

/** The map uploads each frame once per id, so a new picture needs a new one. */
const numbers = new WeakMap<LayerPicture, number>();
let next = 1;
const numberOf = (p: LayerPicture) => {
  let n = numbers.get(p);
  if (!n) numbers.set(p, (n = next++));
  return n;
};

/**
 * Someone's own radar layer over a radar's loop: it finds the scans (live, or
 * up to `until`), paints them in the layer worker and follows every change.
 */
export function useRadarLayer({ code, site, angle, frameCount, until = null, motion = null, place = null, first = null }: {
  code: string;
  site: string;
  angle: number;
  frameCount: number;
  until?: number | null;
  /** The storm's motion as the storm-relative products have it (storm-tools.ts). */
  motion?: SrvMotion | null;
  place?: { lat: number; lon: number } | null;
  /** The time on screen, asked for when the code changes: that picture comes first. */
  first?: (() => number) | null;
}): LayerLoop {
  const [view] = useState(() => new LayerView());
  const state = useSyncExternalStore(view.subscribe, view.getState, view.getState);
  const count = Math.min(frameCount, MAX_LAYER_FRAMES);
  const list = useVolumeList(site, count, until);
  const volumes = useMemo(() => list.volumes.slice(-count - 1).map((v) => ({ ...v, id: "urls" in v.files ? v.files.urls[0]! : v.files.url })), [list.volumes, count]);

  useEffect(() => {
    if (!volumes.length) return;
    const where = getSite(site);
    const at = first ? frameAt(volumes.map((v) => v.time), first()) : -1;
    // Volumes from before 2008 don't say where the radar is.
    view.show({ code, volumes, count: Math.min(count, volumes.length), angle, motion, place, site: where && { lat: where.lat, lon: where.lon }, first: volumes[at]?.id });
  }, [view, code, volumes, count, angle, motion, place, site, first]);
  useEffect(() => () => view.close(), [view]);

  const { frames, pictures } = useMemo(() => {
    const pictures = new Map<string, LayerFrame>();
    const frames = state.frames.map((f): RadarFrame => {
      const id = `layer|${f.id}|${numberOf(f.picture)}`;
      pictures.set(id, f);
      return { id, time: f.time, tileUrl: "", maxzoom: 0, sweep: { sweep: f.picture.sweep, colors: f.picture.colors }, ...(f.windCheck && { windCheck: f.windCheck }) };
    });
    return { frames, pictures };
  }, [state.frames]);
  const elevation = state.frames.at(-1)?.picture.sweep.elevation ?? null;
  const listing = list.isLoading ? "loading" : list.stopped || !volumes.length ? "failed" : "ready";
  const realTime = volumes.slice(-count).some((v) => "urls" in v.files);
  return useMemo(() => ({ ...state, frames, pictures, elevation, listing, realTime }), [state, frames, pictures, elevation, listing, realTime]);
}
