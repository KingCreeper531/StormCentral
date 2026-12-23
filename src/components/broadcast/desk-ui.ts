"use client";

import { create } from "zustand";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore, type BroadcastParts } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";

/** A page that takes the place of the controls beside the picture (or, on a phone, of the buttons under it) until it's closed. */
export type DeskPanel = "warnings" | "layers" | "replay" | "warning" | "ticker" | "scenes" | "graphics" | "more";
/** What's asked before something viewers would notice. */
export type Question = "end" | "leave" | "blocked" | "unready";

interface DeskUi {
  tab: "setup" | "run";
  panel: DeskPanel | null;
  question: Question | null;
  /** What was just done, for a few seconds. */
  note: string | null;
  /** The buttons over the picture on a phone. While they're hidden, a tap brings them back and picks nothing. */
  buttons: boolean;
  setTab: (tab: "setup" | "run") => void;
  openPanel: (panel: DeskPanel | null) => void;
  ask: (question: Question | null) => void;
  say: (note: string | null) => void;
  showButtons: (buttons: boolean) => void;
}

export const NEW_DESK_UI = { tab: "setup", panel: null, question: null, note: null, buttons: true } as const;

/** What's open in the controls. For this visit, and not part of the picture (store/air-store.ts is). */
export const useDeskUi = create<DeskUi>()((set) => ({
  ...NEW_DESK_UI,
  setTab: (tab) => set({ tab, panel: null }),
  openPanel: (panel) => {
    if (panel) useDrawStore.getState().setOpen(false);
    set({ panel });
  },
  ask: (question) => set({ question }),
  say: (note) => set({ note }),
  showButtons: (buttons) => set({ buttons, panel: null }),
}));

/** What can be switched on and off, in the order and with the keys of the controls. */
export const PARTS: readonly { part: keyof BroadcastParts; name: string; key: string; /** Drawn on the radar map: the Pro view has none. */ map?: true }[] = [
  { part: "lower", name: "Warning", key: "w" },
  { part: "bug", name: "Station", key: "n" },
  { part: "counts", name: "Counts", key: "c" },
  { part: "ticker", name: "Ticker", key: "k" },
  { part: "clock", name: "Clock", key: "o" },
  { part: "path", name: "Storm path", key: "p", map: true },
  { part: "drawing", name: "Drawing", key: "g", map: true },
];

/** What a part that's switched on still needs before anything of it shows: the storm's path is the leading warning's, and one of the projected tracks in Layers. */
export const waitsFor = (part: keyof BroadcastParts, parts: BroadcastParts, tracks: boolean): "warning" | "tracks" | null =>
  part !== "path" || !parts.path ? null : !parts.lower ? "warning" : tracks ? null : "tracks";

/** Switches a part on or off. What it can't be seen without comes along. */
export function switchPart(part: keyof BroadcastParts, on: boolean) {
  const { setPart } = useBroadcastStore.getState();
  setPart(part, on);
  if (part !== "path" || !on) return;
  setPart("lower", true);
  const { radar, setRadar } = useAppStore.getState();
  if (!radar.showTracks) setRadar({ showTracks: true }, true);
}

/** On or off. While everything is hidden, picking one brings all of them back, that one included. */
export function togglePart(part: keyof BroadcastParts) {
  const { parts } = useBroadcastStore.getState();
  const { bare, setBare } = useAirStore.getState();
  if (bare) setBare(false);
  switchPart(part, bare || !parts[part] || !!waitsFor(part, parts, useAppStore.getState().radar.showTracks));
}

export function toggleHeld() {
  const { held, setHeld } = useAirStore.getState();
  setHeld(!held, useAppStore.getState().archiveAt != null);
}
export const togglePlaying = () => useAirStore.getState().setPlaying(!useAirStore.getState().playing);
export const toggleBare = () => useAirStore.getState().setBare(!useAirStore.getState().bare);

/** Drawing starts with the drawings showing: nobody draws what viewers can't see. */
export function toggleDrawing() {
  const { open, setOpen } = useDrawStore.getState();
  if (!open) {
    useAirStore.getState().setBare(false);
    useBroadcastStore.getState().setPart("drawing", true);
    useDeskUi.setState({ panel: null });
  }
  setOpen(!open);
}

/** A click leaves the focus on its button, and the next Space would press that again instead of the loop: after one, keys go to the page. */
export function keysToPage(e: React.MouseEvent) {
  const button = e.detail > 0 && e.target instanceof Element ? e.target.closest("button") : null;
  if (button && !button.closest("[role=alertdialog]")) requestAnimationFrame(() => document.activeElement === button && button.blur());
}
