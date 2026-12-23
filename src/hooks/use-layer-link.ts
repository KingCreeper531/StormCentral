"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { readLayerHash, type LinkProblem } from "@/lib/pro/layers/share";

/**
 * The layer that a link brought (lib/pro/layers/share.ts), until it's saved or
 * closed. It isn't saved by itself: whoever opened the link sees its name, its
 * rules and its picture first.
 */
export const useSharedLayer = create<{ layer: { code: string } | { problem: LinkProblem } | null; close: () => void }>()((set) => ({
  layer: null,
  close: () => set({ layer: null }),
}));

/** Takes a layer out of the address, when the app opens with one and when a link is opened in a window that's open already. */
export function useLayerLink() {
  useEffect(() => {
    const take = () => {
      const layer = readLayerHash(window.location.hash);
      if (!layer) return;
      useSharedLayer.setState({ layer });
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
}
