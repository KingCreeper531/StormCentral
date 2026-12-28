/** How the sync with an account goes, for the settings panel (./on: whether there is one). */
import { create } from "zustand";

export type SyncState = "off" | "syncing" | "synced" | "error";
/** For the settings panel. */
export const useSyncStatus = create<{ state: SyncState; at: number | null; error: string | null }>()(() => ({ state: "off", at: null, error: null }));
export const status = (state: SyncState, error: string | null = null) =>
  useSyncStatus.setState((s) => ({ state, error, at: state === "synced" ? Date.now() : s.at }));
