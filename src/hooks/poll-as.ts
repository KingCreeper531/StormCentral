"use client";

import { createContext, useContext } from "react";
import type { ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";

/**
 * The mode the data below is loaded as, where that isn't the app's current
 * one. Broadcast mode is a page of its own and can be opened from any mode,
 * so on air everything refreshes as on the radar, whatever was open before.
 */
export const PollAs = createContext<ModeId | null>(null);

/**
 * The mode a page belongs to, given by the app shell. When someone goes to another mode, the page they leave stays for a
 * moment while the next one is drawn: it goes on as what it is, instead of being worked out anew as the next.
 */
export const PageMode = createContext<ModeId | null>(null);

/** The mode of the page this is on, or the app's where no page says so. */
export function usePageMode(): ModeId {
  const page = useContext(PageMode);
  return useAppStore((s) => page ?? s.mode);
}

/** Whether someone has pressed another mode while this page is still on screen. */
export function leaving(page: ModeId | null): boolean {
  if (!page) return false;
  const { mode, professional } = useAppStore.getState();
  return (mode === "professional" && !professional ? "severe" : mode) !== page;
}
