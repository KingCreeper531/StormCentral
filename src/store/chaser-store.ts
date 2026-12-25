"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SHARE_HOURS, SHARE_HOURS, type ShareHours } from "@/lib/setting-values";
import { CHASER } from "./late";
import { arrived } from "./late-store";
import { followOtherTabs, sharedSettings } from "./shared-storage";

/** What the sharing beacon (components/community/chaser-beacon) is doing, for Settings to show. */
export type BeaconStatus = "off" | "locating" | "live" | "denied" | "vague" | "soon" | "error";

/**
 * Sharing my live position as a storm chaser. Off by default and local to
 * this device; while on, the beacon sends the position until `until`. It's one
 * person's choice: with anyone else signed in here, or nobody, it goes off.
 */
export interface ChaserState {
  hydrated: boolean;
  sharing: boolean;
  /** The account that switched it on (its id), or null while off. */
  by: string | null;
  hours: ShareHours;
  /** When sharing turns itself off (epoch ms), or null while off. */
  until: number | null;
  status: BeaconStatus;
  /** When the server last took my position. */
  lastSentAt: number | null;
  /** My YouTube live stream link, sent with my position so spotters can watch (lib/chasers parseStream). */
  stream: string;
  /** The server left my stream link off the map: its channel name can't be shown. */
  streamRefused: boolean;
  setStreamRefused: (refused: boolean) => void;
  /** On for the account with this id; null turns it off. */
  setSharing: (by: string | null, now?: number) => void;
  setStream: (stream: string) => void;
  setHours: (h: ShareHours, now?: number) => void;
  setStatus: (status: BeaconStatus, lastSentAt?: number) => void;
}

type Persisted = Pick<ChaserState, "sharing" | "by" | "hours" | "until" | "stream">;

/** Restored settings, made safe: a window that ended while the app was closed reads as off, and so does one nobody is known to have opened. */
export function normalizeChaser(p: Partial<Persisted> | null | undefined, now: number): Persisted {
  const hours = (SHARE_HOURS as readonly number[]).includes(p?.hours as number) ? (p!.hours as ShareHours) : DEFAULT_SHARE_HOURS;
  const until = typeof p?.until === "number" && Number.isFinite(p.until) ? p.until : null;
  const by = typeof p?.by === "string" && p.by ? p.by : null;
  const sharing = p?.sharing === true && by != null && until != null && until > now;
  const stream = typeof p?.stream === "string" ? p.stream.slice(0, 200) : "";
  return { sharing, by: sharing ? by : null, hours, until: sharing ? until : null, stream };
}

export const useChaserStore = create<ChaserState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      sharing: false,
      by: null,
      hours: DEFAULT_SHARE_HOURS,
      until: null,
      status: "off",
      lastSentAt: null,
      stream: "",
      streamRefused: false,
      setStreamRefused: (streamRefused) => set({ streamRefused }),
      setStream: (stream) => set({ stream: stream.slice(0, 200), streamRefused: false }),
      setSharing: (by, now = Date.now()) =>
        set(by ? { sharing: true, by, until: now + get().hours * 3_600_000 } : { sharing: false, by: null, until: null, status: "off", lastSentAt: null }),
      // Picking another window while sharing restarts it from now.
      setHours: (hours, now = Date.now()) => set((s) => (s.sharing ? { hours, until: now + hours * 3_600_000 } : { hours })),
      setStatus: (status, lastSentAt) => set((s) => ({ status, lastSentAt: lastSentAt ?? s.lastSentAt })),
    }),
    sharedSettings({
      name: CHASER.name,
      version: 1,
      // Not while it's being made: `arrived` does it.
      skipHydration: true,
      partialize: (s): Persisted => ({ sharing: s.sharing, by: s.by, hours: s.hours, until: s.until, stream: s.stream }),
      merge: (persisted, current) => ({ ...current, ...normalizeChaser(persisted as Partial<Persisted>, Date.now()) }),
      onRehydrateStorage: () => () => useChaserStore.setState({ hydrated: true }),
    }),
  ),
);

// Turning sharing off in one tab has to stop it in all of them.
followOtherTabs(useChaserStore, ["sharing", "by", "hours", "until", "stream"]);

arrived(CHASER.name, useChaserStore, useChaserStore);
