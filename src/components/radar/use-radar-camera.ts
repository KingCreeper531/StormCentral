"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PolygonalGeometry } from "@/lib/geo";

export type Padding = { top: number; right: number; bottom: number; left: number };
type Bounds = [[number, number], [number, number]];

/** The largest difference between two paddings, px. */
const apart = (a: Partial<Padding>, b: Padding) => Math.max(...(["top", "right", "bottom", "left"] as const).map((k) => Math.abs((a[k] ?? 0) - b[k])));

/**
 * What covers the map grows and shrinks by a line of text here and there. The map doesn't move for that: the middle is off
 * by half of it at most, and every move stops the radar loop for a moment.
 */
const A_LINE_OF_TEXT = 24;
export const worthMoving = (now: Partial<Padding>, wanted: Padding) => apart(now, wanted) > A_LINE_OF_TEXT;

/**
 * The padding a map goes to that shows no view of ours. `bar` px of the top are a phone's alerts, which come and go by
 * themselves: they lie over the map's edge and don't push the place down.
 */
export const besideBar = (now: Partial<Padding>, wanted: Padding, bar: number): Padding => ({ ...wanted, top: Math.min(wanted.top, Math.max(now.top ?? 0, wanted.top - bar)) });

/** Shrink padding pairs that would leave less than ~35% of the map (min 160 px) to frame things in. */
export function clampPadding(p: Padding, w: number, h: number): Padding {
  const fit = (a: number, b: number, size: number): [number, number] => {
    const max = size - Math.min(size, Math.max(160, size * 0.35));
    if (a + b <= max) return [a, b];
    const k = Math.max(0, max / (a + b));
    return [Math.round(a * k), Math.round(b * k)];
  };
  const [left, right] = fit(p.left, p.right, w);
  const [top, bottom] = fit(p.top, p.bottom, h);
  return { top, right, bottom, left };
}

/** The box around a warning's area. */
function boundsOf(g: PolygonalGeometry): Bounds {
  const coords = (g.type === "Polygon" ? g.coordinates.flat() : g.coordinates.flat(2)) as [number, number][];
  const lons = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

/**
 * The map's camera: its padding follows what covers the map, so centring and framing use the part people can see;
 * and `showPoint`/`showArea` frame what was picked in a list. While `framed`, the map shows a view of
 * use-warning-frame's, which has its own padding: when the layout changes, that view is fitted again (`reframe`).
 * `bar`: how much of the top padding is the phone's alerts.
 */
export function useRadarCamera(map: MlMap | null, padding: Padding, framed: boolean, reframe: () => void, bar = 0) {
  /** A request to frame bounds, not from further away than now if `near`; `n` makes repeat requests for the same bounds distinct. */
  const [request, setRequest] = useState<{ bounds: Bounds; near: boolean; n: number } | null>(null);
  const done = useRef(0);
  /** The map whose padding has been set before. */
  const padded = useRef<MlMap | null>(null);
  const reframeRef = useRef(reframe);
  useEffect(() => {
    reframeRef.current = reframe;
  });

  useEffect(() => {
    if (!map) return;
    let waiting: (() => void) | null = null;
    // Wait a frame so layout changes that land together (selection, sheet detent, measured bars) become one camera
    // move, not several that cut each other off.
    const id = requestAnimationFrame(() => {
      const el = map.getContainer();
      const pad = clampPadding(padding, el.clientWidth, el.clientHeight);
      if (request && request.n !== done.current) {
        done.current = request.n;
        // Fit inside the padded area with a 32 px margin, then animate camera and padding together.
        const margin = { top: pad.top + 32, right: pad.right + 32, bottom: pad.bottom + 32, left: pad.left + 32 };
        const cam =
          map.cameraForBounds(request.bounds, { padding: margin, absolutePadding: true, maxZoom: 9 }) ??
          map.cameraForBounds(request.bounds, { padding: pad, absolutePadding: true, maxZoom: 9 });
        if (cam?.center) {
          map.flyTo({ center: cam.center, zoom: request.near ? Math.max(cam.zoom ?? 0, map.getZoom()) : cam.zoom, padding: pad, duration: 900, essential: true });
          return;
        }
      }
      const follow = () => {
        // On opening there's nothing to glide from, and while the map moves, only one scan of the loop loads.
        const opening = padded.current !== map;
        padded.current = map;
        if (framed) {
          if (worthMoving(map.getPadding(), padding)) reframeRef.current();
        } else if (opening) {
          if (apart(map.getPadding(), pad) > 0) map.jumpTo({ padding: pad });
        } else {
          const to = besideBar(map.getPadding(), pad, bar);
          if (worthMoving(map.getPadding(), to)) map.easeTo({ padding: to, duration: 250 });
        }
      };
      // A glide on its way (to the warning, to another place) carries its own padding: it isn't cut short.
      if (map.isMoving()) map.once("moveend", (waiting = () => requestAnimationFrame(follow)));
      else follow();
    });
    return () => {
      cancelAnimationFrame(id);
      if (waiting) map.off("moveend", waiting);
    };
  }, [map, padding, request, framed, bar]);

  const show = useCallback((bounds: Bounds, near = false) => setRequest((r) => ({ bounds, near, n: (r?.n ?? 0) + 1 })), []);
  /** Centres the map on a point with `d` degrees to each side in view; `near`: closer in already, it stays that close. */
  const showPoint = useCallback((p: { lat: number; lon: number }, { d = 0.6, near = true } = {}) => show([[p.lon - d, p.lat - d], [p.lon + d, p.lat + d]], near), [show]);
  const showArea = useCallback((g: PolygonalGeometry) => show(boundsOf(g)), [show]);
  return { showPoint, showArea };
}
