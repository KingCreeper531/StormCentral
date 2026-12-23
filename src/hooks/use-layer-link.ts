"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { LinkProblem } from "@/lib/pro/layers/share";

/**
 * The layer that a link brought (lib/pro/layers/share.ts), until it's saved or
 * closed. It isn't saved by itself: whoever opened the link sees its name, its
 * rules and its picture first.
 */
export const useSharedLayer = create<{ layer: { code: string } | { problem: LinkProblem } | null; close: () => void }>()((set) => ({
  layer: null,
  close: () => set({ layer: null }),
}));

/** Takes a layer out of the address. The page starts without the code that reads it, which nearly nobody needs. */
export async function takeLayerLink() {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith("#layer=")) return;
  const address = (tail: string) => window.history.replaceState(window.history.state, "", `${pathname}${window.location.search || search}${tail}`);
  address("");
  try {
    const { readLayerHash } = await import("@/lib/pro/layers/share");
    useSharedLayer.setState({ layer: readLayerHash(hash) });
  } catch {
    // Offline, say. Loading the page again tries again.
    if (!window.location.hash) address(hash);
  }
}

/** Looks for one when the app opens, and when a link is opened in a window that's open already. */
export function useLayerLink() {
  useEffect(() => {
    void takeLayerLink();
    const take = () => void takeLayerLink();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
}
