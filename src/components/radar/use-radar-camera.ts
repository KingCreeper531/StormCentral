"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PolygonalGeometry } from "@/lib/geo";
import { clampPadding, type Padding } from "@/lib/map/padding";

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

/** Alerts that take more than a third of what's left of the map: a place in the middle would lie right under them. */
const takesMuch = (wanted: Padding, bar: number, height: number) => bar > (height - wanted.top + bar - wanted.bottom) / 3;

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

/** What was picked is shown no nearer than this: a storm needs what's around it. */
const MOST_ZOOM = 9;
/**
 * The map's camera: its padding follows what covers the map, so centring and framing use the part people can see;
 * and `showPoint`/`showArea` frame what was picked in a list. While `framed`, the map shows a view of
 * use-warning-frame's, which has its own padding: when the layout changes, that view is fitted again (`reframe`).
 * `bar`: how much of the top padding is the phone's alerts.
 */
export function useRadarCamera(map: MlMap | null, padding: Padding, framed: boolean, reframe: () => void, bar = 0) {
  /** A request to frame bounds, not from further away than now if `near`; `n` makes repeat requests for the same bounds distinct. */
  const [request, setRequest] = useState<{ bounds: Bounds; near: boolean; most: number; n: number } | null>(null);
  const done = useRef(0);
  /** The map whose padding has been set before. */
  const padded = useRef<MlMap | null>(null);
  /** The map that isn't moved out from under the alerts any more: the person has moved it or picked something, or it has made way once. */
  const settled = useRef<MlMap | null>(null);
  useEffect(() => {
    if (!map) return;
    const moved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) settled.current = map;
    };
    map.on("movestart", moved);
    return () => void map.off("movestart", moved);
  }, [map]);
  const reframeRef = useRef(reframe);
  useEffect(() => {
    reframeRef.current = reframe;
  });

  useEffect(() => {
    if (!map) return;
    let waiting: (() => void) | null = null;
    let gone = false;
    const opening = padded.current !== map;
    // A map that has just come has nothing to glide from: it's right in the very frame it comes in, or the warnings that
    // are drawn on it already would jump. The same goes for what's measured later in that frame.
    if (opening && !framed && !(request && request.n !== done.current) && !map.isMoving()) {
      const pad = clampPadding(padding, map.getContainer().clientWidth, map.getContainer().clientHeight);
      if (apart(map.getPadding(), pad) > 0) map.jumpTo({ padding: pad });
    }
    // Wait a frame so layout changes that land together (selection, sheet detent, measured bars) become one camera
    // move, not several that cut each other off.
    const id = requestAnimationFrame(() => {
      const el = map.getContainer();
      const pad = clampPadding(padding, el.clientWidth, el.clientHeight);
      if (request && request.n !== done.current) {
        done.current = request.n;
        settled.current = map;
        // Fit inside the padded area with a 32 px margin, then animate camera and padding together.
        const margin = { top: pad.top + 32, right: pad.right + 32, bottom: pad.bottom + 32, left: pad.left + 32 };
        const cam =
          map.cameraForBounds(request.bounds, { padding: margin, absolutePadding: true, maxZoom: request.most }) ??
          map.cameraForBounds(request.bounds, { padding: pad, absolutePadding: true, maxZoom: request.most });
        if (cam?.center) {
          map.flyTo({ center: cam.center, zoom: request.near ? Math.max(cam.zoom ?? 0, map.getZoom()) : cam.zoom, padding: pad, duration: 900, essential: true });
          return;
        }
      }
      const follow = () => {
        // On opening there's nothing to glide from, and while the map moves, only one scan of the loop loads.
        padded.current = map;
        if (framed) {
          if (worthMoving(map.getPadding(), padding)) reframeRef.current();
        } else if (opening) {
          if (apart(map.getPadding(), pad) > 0) map.jumpTo({ padding: pad });
        } else {
          const makesWay = settled.current !== map && takesMuch(padding, bar, el.clientHeight);
          if (makesWay) settled.current = map;
          const to = makesWay ? pad : besideBar(map.getPadding(), pad, bar);
          if (worthMoving(map.getPadding(), to)) map.easeTo({ padding: to, duration: 250 });
        }
      };
      // A glide on its way (to the warning, to another place) carries its own padding: it isn't cut short.
      // One can follow right on another (the way back from a storm in 3D, after the map has laid itself flat): then on.
      const whenStill = () => {
        if (gone) return;
        if (map.isMoving()) map.once("moveend", (waiting = () => requestAnimationFrame(whenStill)));
        else follow();
      };
      whenStill();
    });
    return () => {
      gone = true;
      cancelAnimationFrame(id);
      if (waiting) map.off("moveend", waiting);
    };
  }, [map, padding, request, framed, bar]);

  const show = useCallback((bounds: Bounds, near = false, most = MOST_ZOOM) => setRequest((r) => ({ bounds, near, most, n: (r?.n ?? 0) + 1 })), []);
  /** Centres the map on a point with `d` degrees to each side in view; `near`: closer in already, it stays that close. */
  const showPoint = useCallback((p: { lat: number; lon: number }, { d = 0.6, near = true } = {}) => show([[p.lon - d, p.lat - d], [p.lon + d, p.lat + d]], near), [show]);
  /** All of an area, as near as it fits but no nearer than `most`. */
  const showArea = useCallback((g: PolygonalGeometry, most?: number) => show(boundsOf(g), false, most), [show]);
  return { showPoint, showArea };
}
