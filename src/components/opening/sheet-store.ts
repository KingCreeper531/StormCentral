"use client";

import { create } from "zustand";
import type { WeatherAlert } from "@/lib/api/types";

/**
 * Which warning sheet is open. The sheets themselves are drawn once for the
 * whole app (opening-host.tsx), so any page can open one with a call, and one
 * that's being read stays open when the page under it changes: the warning
 * ends, the phone is turned, the layout switches.
 */
interface SheetState {
  view: { kind: "do" | "read"; alert: WeatherAlert; /** The text was opened from "What to do": offer the way back. */ from?: "do" } | null;
}

export const useWarningSheet = create<SheetState>(() => ({ view: null }));

/** "What to do" for a warning: the steps, what the agency says, and the other warnings to act on. */
export const openWhatToDo = (alert: WeatherAlert) => useWarningSheet.setState({ view: { kind: "do", alert } });

/** The whole official text of any alert. */
export const openWarningText = (alert: WeatherAlert, from?: "do") => useWarningSheet.setState({ view: { kind: "read", alert, from } });

export const closeWarningSheet = () => useWarningSheet.setState({ view: null });
