"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DRAG_PX, fingerSpeed, glide, held, SHORT_PX, type Glide, type Trace } from "@/lib/sheet-motion";

/** The sheet's own speed counts when it moved this recently, ms. */
const MOVING_MS = 30;
/** It would go on for about this long at the finger's speed, s. */
const AHEAD_S = 0.18;

/**
 * Moves the sheet: `ref` goes on it, `grab` on what it's taken by. `end`: how far down it goes. `rest`: where it is when
 * nobody holds it, and it glides there whenever that changes. `letGo` gets where it would come to with the
 * finger's speed, or nearly, and says where it goes from there, and how to tell the page (`then`).
 */
export function useSheetDrag({ rest, end, letGo, low }: { rest: number; end: number; low?: boolean; letGo: (y: number) => { to: number; then?: () => void } }) {
  const ref = useRef<HTMLDivElement>(null);
  // Only for the first drawing: from then on it's moved without React.
  const [first] = useState(rest);
  const place = useRef({ y: rest, speed: 0, at: 0 });
  const frame = useRef(0);
  const goal = useRef<number | null>(null);
  const holding = useRef<(() => void) | null>(null);
  const now = useRef({ rest, end, low, letGo });
  useEffect(() => {
    now.current = { rest, end, low, letGo };
  });

  const put = useCallback((y: number, speed: number) => {
    place.current = { y, speed, at: performance.now() };
    if (!ref.current) return;
    ref.current.style.transform = `translateY(${y}px)`;
    // Where it is, for its height beside a warning's bar (ui/sheet). Only while there is one, or where the window is lower than the sheet (`low`): on a slow phone every frame paid for it.
    ref.current.style.setProperty("--sheet-y", now.current.low || document.documentElement.dataset.over ? `${y}px` : "");
  }, []);
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    goal.current = null;
  }, []);
  const glideTo = useCallback(
    (to: number) => {
      if (goal.current === to) return;
      stop();
      const { y, speed, at } = place.current;
      if (y === to) return;
      // Who asked their device for less motion sees it there at once. It still follows the finger: that's their own motion.
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return put(to, 0);
      goal.current = to;
      const way: Glide = glide(y, to, performance.now() - at <= MOVING_MS ? speed : 0);
      const began = performance.now();
      const step = (time: number) => {
        const p = way.at(Math.max(0, time - began) / 1000);
        put(p.y, p.speed);
        if (p.done) goal.current = null;
        else frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [put, stop],
  );

  // The window became a phone's: a new sheet, which is where the last one was. Sent elsewhere (`rest`): before that is
  // painted, or it would have the height of where it goes for a moment.
  useLayoutEffect(() => {
    put(place.current.y, place.current.speed);
  }, [put, rest]);
  useEffect(() => {
    if (!holding.current) glideTo(rest);
  }, [rest, glideTo]);
  useEffect(
    () => () => {
      holding.current?.();
      stop();
    },
    [stop],
  );

  const grab = useCallback(
    (e: React.PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      holding.current?.();
      // A finger on it stops it where it is.
      stop();
      const id = e.pointerId;
      // From where its top edge is seen: a warning's bar keeps that lower (ui/sheet), and the finger pulled for nothing until it was clear of it.
      const el = ref.current!;
      put(place.current.y + +el.dataset.sheet! - el.offsetHeight, 0);
      const from = place.current.y;
      const trace: Trace[] = [{ x: e.pageX, y: e.pageY, at: e.timeStamp }];
      let latest: Trace | null = null;
      let dragging = false;
      let due = 0;
      const follow = () => {
        due = 0;
        if (!latest) return;
        const [dx, dy] = [latest.x - trace[0]!.x, latest.y - trace[0]!.y];
        if (!dragging && Math.hypot(dx, dy) < DRAG_PX) return;
        dragging = true;
        const at = performance.now();
        const before = place.current;
        // When the finger was there, not when a busy phone came to draw it: or a flick would count as slow.
        trace.push(latest);
        latest = null;
        const y = held(from + dy, now.current.end);
        put(y, at > before.at ? ((y - before.y) / Math.min(at - before.at, MOVING_MS)) * 1000 : before.speed);
      };
      const move = (m: PointerEvent) => {
        if (m.pointerId !== id) return;
        latest = { x: m.pageX, y: m.pageY, at: m.timeStamp };
        due ||= requestAnimationFrame(follow);
      };
      const release = () => {
        cancelAnimationFrame(due);
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
        holding.current = null;
      };
      const up = (u: PointerEvent) => {
        if (u.pointerId !== id) return;
        // The last bit of the way may still wait for its frame.
        follow();
        release();
        const { rest, letGo } = now.current;
        if (!dragging) return glideTo(rest);
        const speed = fingerSpeed(trace, u.timeStamp);
        const short = Math.abs(trace.at(-1)!.y - trace[0]!.y + speed * AHEAD_S) < SHORT_PX;
        const { to, then } = short ? { to: rest } : letGo(place.current.y + speed * AHEAD_S);
        glideTo(to);
        // In a frame of its own: told within the touch itself, React would draw the whole page before the sheet moves on.
        if (then) requestAnimationFrame(then);
        // A mouse that lets go of the handle also clicks it: that was the drag's end, not a press.
        const press = (c: MouseEvent) => (c.stopPropagation(), c.preventDefault());
        window.addEventListener("click", press, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", press, true));
      };
      holding.current = release;
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", up, true);
    },
    [glideTo, put, stop],
  );
  return { ref, grab, style: { transform: `translateY(${first}px)` } };
}
