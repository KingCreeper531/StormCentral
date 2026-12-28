"use client";

import type { Map as MlMap } from "maplibre-gl";
import { Navigation2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useMapTilt } from "@/hooks/use-map-tilt";
import { dropOldStep } from "@/lib/back-closes";
import { useT } from "@/lib/i18n/use-t";
import { BUILDINGS_FROM } from "@/lib/map/buildings-3d";
import { START_PITCH, tilts } from "@/lib/map/style";
import { afterTap, triedToTilt, type Touches } from "@/lib/map/three-d";
import { useMapStyleStore } from "@/store/map-style-store";
import { useStorm3d } from "@/store/storm-3d-store";
import { useVisit3d } from "@/store/visit-3d-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { Button, IconButton } from "../ui/button";

const KEY = "stormcentral:3d-hint";
const wasOffered = () => {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return true;
  }
};
const offered = () => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* it's offered again next time, then */
  }
};

/** Calls `f` when somebody tries to tilt a map that doesn't: two fingers up or down, or a drag with the right mouse button. */
function onTiltTried(map: MlMap, f: () => void): () => void {
  const el = map.getCanvasContainer();
  let from: Touches | null = null;
  let press: [x: number, y: number] | null = null;
  const at = (e: TouchEvent): Touches | null => (e.touches.length === 2 ? [[e.touches[0]!.clientX, e.touches[0]!.clientY], [e.touches[1]!.clientX, e.touches[1]!.clientY]] : null);
  const start = (e: TouchEvent) => void (from = at(e));
  const move = (e: TouchEvent) => {
    const now = at(e);
    if (!from || !now || !triedToTilt(from, now)) return;
    from = null;
    f();
  };
  const down = (e: MouseEvent) => void (press = e.button === 2 || (e.button === 0 && e.ctrlKey) ? [e.clientX, e.clientY] : null);
  const drag = (e: MouseEvent) => {
    if (!press || !e.buttons || Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 24) return;
    press = null;
    f();
  };
  el.addEventListener("touchstart", start, { passive: true });
  el.addEventListener("touchmove", move, { passive: true });
  el.addEventListener("mousedown", down);
  el.addEventListener("mousemove", drag);
  return () => {
    el.removeEventListener("touchstart", start);
    el.removeEventListener("touchmove", move);
    el.removeEventListener("mousedown", down);
    el.removeEventListener("mousemove", drag);
  };
}

/** The streets are close enough for buildings to be seen. */
function useNear(map: MlMap): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      map.on("zoom", changed);
      return () => void map.off("zoom", changed);
    },
    [map],
  );
  return useSyncExternalStore(subscribe, () => map.getZoom() >= BUILDINGS_FROM);
}

/**
 * The 3D button by the zoom buttons. A tap has the buildings stand up and tilts the map for this visit, the next takes it back.
 * From far away no building can be seen: then a line in `line`, the foot of the map, says to zoom in.
 * The same line comes once for somebody who tries to tilt a flat map. The switches are in Layers, Map style.
 */
export function ThreeD({ map, line, wide, className }: { map: MlMap; /** Where the line goes. */ line: HTMLElement | null; /** With a word under it. */ wide?: boolean; className: string }) {
  const t = useT();
  const visit = useVisit3d((s) => s.on);
  const tilt = useMapTilt(map, visit);
  const near = useNear(map);
  const style = useMapStyleStore((s) => s.style);
  const button = useRef<HTMLButtonElement>(null);
  // The step a storm in 3D put into the history is still there after the page was loaded again. Here, as this file isn't in Radar's start.
  useEffect(() => {
    if (!useStorm3d.getState().cell) dropOldStep();
  }, []);
  const [asked, setAsked] = useState(false);
  const off = !tilt;
  const canSay = !!line;
  useEffect(() => {
    if (!off || !canSay || wasOffered()) return;
    const stop = onTiltTried(map, () => {
      stop();
      offered();
      setAsked(true);
    });
    return stop;
  }, [map, off, canSay]);

  // Switched on or off in the settings: they have the say again.
  const { buildings3d } = style;
  const before = useRef(buildings3d);
  useEffect(() => {
    if (before.current !== buildings3d) useVisit3d.setState({ on: false });
    before.current = buildings3d;
  }, [buildings3d]);
  /** Laid flat by the person: then it doesn't tilt by itself. */
  const laid = useRef(false);
  useEffect(() => {
    const tilted = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) laid.current = map.getPitch() < 1;
    };
    map.on("pitchend", tilted);
    return () => void map.off("pitchend", tilted);
  }, [map]);
  // Far out a map with only buildings lies flat. It tilts by itself when somebody comes close, once it's at rest.
  const lies = !!tilt?.flat && !style.terrain3d;
  const far = useRef(!near);
  useEffect(() => {
    if (!near) far.current = true;
    if (!near || !lies || !far.current) return;
    const up = () => {
      if (map.isMoving()) return;
      far.current = false;
      map.off("moveend", up);
      if (!laid.current) map.easeTo({ pitch: START_PITCH, duration: 700 });
    };
    map.on("moveend", up);
    up();
    return () => void map.off("moveend", up);
  }, [map, near, lies]);

  const turnOn = () => {
    laid.current = false;
    // The line goes, and its button with it: the focus stays by the map's buttons.
    if (line?.contains(document.activeElement)) button.current?.focus({ preventScroll: true });
    setAsked(false);
    offered();
    // What's on already only has to be tilted; else the map tilts by itself (map/layers/tilt-layer).
    if (tilt) tilt.toggle();
    else useVisit3d.setState({ on: true });
  };
  const press = () => {
    const next = afterTap({ on: !!tilt, flat: !tilt || tilt.flat, terrain: style.terrain3d, near });
    if (next === "flatten") {
      laid.current = true;
      // Takes back what the button did; what the settings have in 3D is only laid flat.
      useVisit3d.setState({ on: false });
      if (tilts(style) || useStorm3d.getState().map === map) tilt!.toggle();
    } else if (next === "tilt") {
      laid.current = false;
      tilt!.toggle();
    } else if (next === "buildings") turnOn();
    else setAsked(!asked);
  };
  const label = t(!tilt ? (near ? "3D buildings" : "3D view") : tilt.flat ? "Tilt the map" : "Flat again, north up");
  const standing = !!tilt && !tilt.flat;
  return (
    <>
      <button ref={button} type="button" aria-label={label} title={label} onClick={press} className={className}>
        {standing ? (
          // Points north, and leans as the map does.
          <Navigation2 className="size-[min(1.25rem,25px)] fill-current" style={{ transform: `rotateX(${tilt.pitch}deg) rotateZ(${-tilt.bearing}deg)` }} aria-hidden />
        ) : (
          <span aria-hidden className="grid h-[min(1.25rem,25px)] place-items-center text-[min(0.9375rem,19px)] font-bold">3D</span>
        )}
        {wide && t(!tilt ? "3D view" : tilt.flat ? "Tilt map" : "Flat map")}
      </button>
      {line &&
        createPortal(
          <div role="status">
            {asked && !standing && (
              <div {...MAP_OVERLAY} data-says className="on-frame map-card pointer-events-auto flex w-fit max-w-full items-center gap-x-2 py-1 pl-3 text-[0.8125rem] leading-[1.125rem] text-ink-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0">{t(near ? "Buildings can stand up in 3D." : "Zoom in to see buildings in 3D.")}</span>
                  {near && (
                    <Button size="sm" onClick={turnOn}>
                      {t("Turn on 3D")}
                    </Button>
                  )}
                </div>
                <IconButton
                  size="sm"
                  label={t("Close")}
                  onClick={() => {
                    button.current?.focus({ preventScroll: true });
                    setAsked(false);
                  }}
                  className="shrink-0 self-start"
                >
                  <X className="size-3.5" aria-hidden />
                </IconButton>
              </div>
            )}
          </div>,
          line,
        )}
    </>
  );
}
