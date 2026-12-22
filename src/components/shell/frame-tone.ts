"use client";

import { useLayoutEffect } from "react";
import { create } from "zustand";
import { useIsDesktop } from "@/hooks/use-media-query";
import { setEdges } from "@/lib/theme";

/** The frame's colours (globals.css `on-frame`), or the quiet-day sky's (`on-sky`). */
export type FrameTone = "frame" | "sky";

const useToneStore = create<{ tone: FrameTone }>(() => ({ tone: "frame" }));

/**
 * For a page whose top is the pale sky: the phone top bar above it takes the
 * sky's colours too, and with it the browser's bar and the Android clock.
 * Back to the frame when the page goes away. From 768 px the bar isn't there.
 * `useFrameTone(quiet ? "sky" : "frame")`
 */
export function useFrameTone(tone: FrameTone) {
  useLayoutEffect(() => {
    useToneStore.setState({ tone });
    return () => useToneStore.setState({ tone: "frame" });
  }, [tone]);
}

/** The tone the page on screen asked for. */
export const usePhoneBarTone = () => useToneStore((s) => s.tone);

/** Tells lib/theme what lies along the window's top and bottom edges while the app's frame is on screen. */
export function useFrameEdges() {
  const desktop = useIsDesktop();
  const tone = usePhoneBarTone();
  useLayoutEffect(() => {
    // From 768 px the rail and the place bar are at the top, and the page itself reaches the bottom.
    setEdges({ top: desktop ? "frame" : tone, bottom: desktop ? "page" : "frame" });
  }, [desktop, tone]);
  useLayoutEffect(() => () => setEdges(null), []);
}
