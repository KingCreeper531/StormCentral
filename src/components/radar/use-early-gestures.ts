"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useLayoutEffect, useRef } from "react";
import { moved, type FlatCamera, type Spot } from "@/lib/map/flat-camera";

/** The wheel has come to rest. */
const WHEEL_REST_MS = 200;
/** Farther than this isn't a tap: a finger is never quite still. */
const TAP_PX = 8;
/** MapLibre's own pace for a mouse's wheel. */
const wheelZoom = (delta: number) => Math.log2(2 / (1 + Math.exp(-Math.abs(delta / 450)))) * (delta > 0 ? -1 : 1);

const between = (all: readonly Spot[]): Spot => ({ x: all.reduce((n, p) => n + p.x, 0) / all.length, y: all.reduce((n, p) => n + p.y, 0) / all.length });
const apart = ([a, b]: readonly Spot[]) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0);

/**
 * Fingers, the mouse and its wheel on the picture before the map (./map-stage): one drags, two zoom as well. What is
 * still down when the map is made goes on moving that until it lets go: the map itself never heard it come down. `onTap`:
 * a press that didn't move, also on the map as long as the picture lies on it.
 */
export function useEarlyGestures(host: React.RefObject<HTMLElement | null>, camera: FlatCamera | null, map: MlMap | null, onTap: (at: Spot) => void) {
  const on = useRef({ camera, map, onTap });
  useLayoutEffect(() => {
    on.current = { camera, map, onTap };
  });
  useEffect(() => {
    const el = host.current;
    const around = el?.parentElement;
    if (!el || !around) return;
    const down = new Map<number, Spot>();
    let held: FlatCamera | null = null;
    /** The press that may still be a tap. */
    let tap: { id: number; at: Spot } | null = null;
    const spot = (e: MouseEvent): Spot => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    // What lies over the map has its own presses.
    const onMap = (e: Event) => e.target instanceof Element && (e.target === el || !!e.target.closest("[data-map]"));
    const letGo = (e: Event) => {
      down.clear();
      held?.letGo(e);
      held = null;
    };
    const press = (e: PointerEvent) => {
      const { camera } = on.current;
      if (!onMap(e) || e.button !== 0) return;
      tap = down.size || !e.isPrimary ? null : { id: e.pointerId, at: spot(e) };
      // The map has this one: ours would pull at it too.
      if (!camera) return letGo(e);
      if (down.size === 2) return;
      down.set(e.pointerId, spot(e));
      (held ??= camera).grab(e);
    };
    const move = (e: PointerEvent) => {
      if (tap?.id === e.pointerId && apart([tap.at, spot(e)]) > TAP_PX) tap = null;
      if (!down.has(e.pointerId)) return;
      const was = [...down.values()];
      down.set(e.pointerId, spot(e));
      const is = [...down.values()];
      const [from, to] = [between(was), between(is)];
      const closer = apart(was) > 0 && apart(is) > 0 ? Math.log2(apart(is) / apart(was)) : 0;
      const { camera, map } = on.current;
      if (camera) camera.drag(from, to, closer, e);
      else map?.jumpTo(moved(map, from, to, closer));
    };
    const up = (e: PointerEvent) => {
      if (down.delete(e.pointerId) && !down.size) letGo(e);
      if (tap?.id !== e.pointerId) return;
      const { at } = tap;
      tap = null;
      if (e.type === "pointerup") on.current.onTap(at);
    };
    let rest: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      const { camera } = on.current;
      if (!camera || !onMap(e)) return;
      e.preventDefault();
      const at = spot(e);
      camera.grab(e);
      camera.drag(at, at, wheelZoom(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY), e);
      clearTimeout(rest);
      rest = setTimeout(() => !down.size && camera.letGo(e), WHEEL_REST_MS);
    };
    around.addEventListener("pointerdown", press);
    around.addEventListener("wheel", wheel, { passive: false });
    // On the window: what was pressed may lie under the map by now.
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      clearTimeout(rest);
      around.removeEventListener("pointerdown", press);
      around.removeEventListener("wheel", wheel);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [host]);
}
