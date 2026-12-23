"use client";

import { useEffect, useEffectEvent } from "react";
import { desktopBridge } from "@/lib/native/desktop";
import { useAirStore } from "@/store/air-store";

const onAir = () => useAirStore.getState().since != null;

/**
 * Closing or reloading a window that's on air asks first (once someone has
 * clicked in it: browsers show no question for a window nobody touched). Not
 * in the installed apps' own window: they show no question for a page that
 * wants to stay, they just stay open, and Quit would seem broken. Their
 * picture's window has no bridge, and desktop/main.mjs asks for it.
 */
export function guardClosing(): () => void {
  if (desktopBridge()) return () => {};
  const closing = (e: Event) => {
    if (onAir()) e.preventDefault();
  };
  window.addEventListener("beforeunload", closing);
  return () => window.removeEventListener("beforeunload", closing);
}

/** The browser's Back button, while on air: the page stays, and `asked` puts the question. */
export function guardBack(asked: () => void, /** This page's own. */ address: () => string): () => void {
  // One step more to go back to.
  const stay = () => window.history.pushState(window.history.state, "", address());
  stay();
  let step = true;
  const back = () => {
    if (onAir()) {
      stay();
      asked();
    } else if (step) {
      // Not on air any more: the step that was put in is no place to stop at.
      step = false;
      window.history.back();
    }
  };
  window.addEventListener("popstate", back);
  return () => window.removeEventListener("popstate", back);
}

export function useGuardClosing() {
  useEffect(() => guardClosing(), []);
}

export function useGuardBack(on: boolean, onBack: () => void, address: string) {
  const asked = useEffectEvent(onBack);
  const now = useEffectEvent(() => address);
  useEffect(() => (on ? guardBack(() => asked(), () => now()) : undefined), [on]);
}
