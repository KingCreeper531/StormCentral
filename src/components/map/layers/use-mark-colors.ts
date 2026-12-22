"use client";

import { useSyncExternalStore } from "react";
import { BUILT_IN_MARKS, markColors, type MarkColors } from "@/lib/map-mark-colors";

/**
 * The marks' colours in the theme on screen (lib/map-mark-colors), read from the frame tokens again whenever the
 * theme changes: light, dark, a theme add-on or its colours. One observer for every map on the page, and the same
 * object while the colours stay the same, so nothing redraws for nothing.
 */
let current: MarkColors = BUILT_IN_MARKS;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();

/**
 * A token as the browser computes it: a probe resolves var() and color-mix(), which getPropertyValue leaves as text.
 * Without `forced-color-adjust` a Windows contrast theme would give every token the one colour of its text.
 */
function computed(token: string): string | undefined {
  const root = document.documentElement;
  if (!getComputedStyle(root).getPropertyValue(token).trim()) return undefined;
  const probe = document.createElement("span");
  probe.style.cssText = `display:none;forced-color-adjust:none;color:var(${token})`;
  root.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

function read(): boolean {
  const next = markColors({ frame: computed("--color-frame"), ink: computed("--color-frame-ink"), accent: computed("--color-accent") });
  if (next.frame === current.frame && next.ink === current.ink && next.dot === current.dot) return false;
  current = next;
  return true;
}

function subscribe(cb: () => void) {
  if (!observer) {
    observer = new MutationObserver(() => {
      if (read()) for (const l of listeners) l();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-theme", "data-custom"] });
    if (read()) queueMicrotask(cb);
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
    if (listeners.size) return;
    observer?.disconnect();
    observer = null;
  };
}

export const useMarkColors = (): MarkColors => useSyncExternalStore(subscribe, () => current, () => BUILT_IN_MARKS);
