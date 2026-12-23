"use client";

import { create } from "zustand";
import type { LeadPick } from "@/lib/broadcast/lead";

/**
 * What the person at the controls decided for the picture that's on air now:
 * plain values, so a page with the controls can send them to the window with
 * the picture. For this visit only: tomorrow's broadcast starts by itself again.
 */
export interface AirSession {
  /** The warning that leads: by itself, none, or the one picked. */
  pick: LeadPick;
  /** The map goes to the warning that leads. Off after moving the map by hand, until the next pick. */
  follow: boolean;
  /** "Hold the picture": viewers keep the last one. */
  held: boolean;
}

interface AirState extends AirSession {
  /** Picking one also brings the map to it. */
  setPick: (pick: LeadPick) => void;
  setFollow: (follow: boolean) => void;
  setHeld: (held: boolean) => void;
}

export const useAirStore = create<AirState>()((set) => ({
  pick: "auto",
  follow: true,
  held: false,
  setPick: (pick) => set({ pick, follow: true }),
  setFollow: (follow) => set({ follow }),
  setHeld: (held) => set({ held }),
}));
