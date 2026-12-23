"use client";

import { create } from "zustand";
import type { LeadPick } from "@/lib/broadcast/lead";

/**
 * What the person at the controls decided for the picture that's on air now:
 * plain values, so the page with the controls can send them to the window with
 * the picture (lib/broadcast/link.ts). For this visit only: tomorrow's
 * broadcast starts by itself again.
 */
export interface AirSession {
  /** The warning that leads: by itself, none, or the one picked. */
  pick: LeadPick;
  /** The map goes to the warning that leads. Off after moving the map by hand, until the next pick. */
  follow: boolean;
  /** "Hold the picture": viewers keep the last one. */
  held: boolean;
  /** Since when, so nobody forgets it. */
  heldSince: number | null;
  /** What's held is an old storm's picture, whatever goes on underneath by now. */
  heldReplay: boolean;
  /** The scene on air, by its id. */
  scene: string | null;
  /** Counts the times a scene was picked, so the same one can be shown again. */
  sceneTurn: number;
  /** The scenes take turns. */
  tour: boolean;
  /** The loop runs, or stands still. */
  playing: boolean;
  /** The scan it stands still on, by its time. */
  at: number | null;
  /** "Hide all": every part that can be switched off is, without touching the switches. */
  bare: boolean;
  /** On air since this moment. */
  since: number | null;
}

interface AirState extends AirSession {
  /** Picking one also brings the map to it, and leaves the scene. */
  setPick: (pick: LeadPick) => void;
  setFollow: (follow: boolean) => void;
  /** `replay`: it's an old storm that's held. */
  setHeld: (held: boolean, replay?: boolean) => void;
  /** A picked warning belongs to the view it was picked in: a scene chooses its own again. */
  goScene: (id: string) => void;
  leaveScene: () => void;
  setTour: (tour: boolean) => void;
  setPlaying: (playing: boolean) => void;
  /** Stops the loop on this scan. */
  showScan: (at: number) => void;
  setBare: (bare: boolean) => void;
  goOnAir: () => void;
  goOffAir: () => void;
}

export const NEW_SESSION: AirSession = { pick: "auto", follow: true, held: false, heldSince: null, heldReplay: false, scene: null, sceneTurn: 0, tour: false, playing: true, at: null, bare: false, since: null };

export const useAirStore = create<AirState>()((set) => ({
  ...NEW_SESSION,
  setPick: (pick) => set(typeof pick === "object" ? { pick, follow: true, scene: null, tour: false } : { pick, follow: true }),
  setFollow: (follow) => set({ follow }),
  setHeld: (held, replay = false) => set({ held, heldSince: held ? Date.now() : null, heldReplay: held && replay }),
  goScene: (scene) => set((s) => ({ scene, sceneTurn: s.sceneTurn + 1, pick: typeof s.pick === "object" ? "auto" : s.pick })),
  leaveScene: () => set({ scene: null, tour: false }),
  setTour: (tour) => set({ tour }),
  setPlaying: (playing) => set({ playing, at: null }),
  showScan: (at) => set({ playing: false, at }),
  setBare: (bare) => set({ bare }),
  goOnAir: () => set((s) => ({ since: s.since ?? Date.now() })),
  goOffAir: () => set({ since: null, held: false, heldSince: null, heldReplay: false, tour: false }),
}));
