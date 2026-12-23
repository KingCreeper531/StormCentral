"use client";

import { createJSONStorage, type PersistStorage } from "zustand/middleware";
import { mergeChanges, sameJson } from "@/lib/merge";

/**
 * Local storage for a store's saved settings that several open tabs or windows
 * write to. Each keeps its settings in memory, so a plain save would put back
 * everything another tab has changed since: this one writes only what this tab
 * changed, over what is there.
 */
export function sharedStorage<S>(): PersistStorage<S> | undefined {
  // None when site data is blocked: the store then runs on its defaults.
  const json = createJSONStorage<S>(() => localStorage);
  if (!json) return undefined;
  /** This tab's settings as last read or saved, and the text it left in storage. */
  let mine: S | undefined;
  let wrote: string | null = null;
  return {
    ...json,
    getItem: (name) => {
      const saved = json.getItem(name) as Awaited<ReturnType<typeof json.getItem>>;
      mine = saved?.state;
      wrote = localStorage.getItem(name);
      return saved;
    },
    setItem: (name, value) => {
      let state = value.state;
      if (mine !== undefined && localStorage.getItem(name) !== wrote) {
        const other = json.getItem(name) as Awaited<ReturnType<typeof json.getItem>>;
        if (other && other.version === value.version) state = mergeChanges(mine, state, other.state, "mine");
      }
      mine = value.state;
      json.setItem(name, { ...value, state });
      wrote = localStorage.getItem(name);
    },
  };
}

interface FollowingStore<S> {
  getState: () => S;
  setState: (patch: Partial<S>) => void;
  persist?: { getOptions: () => { name?: string; merge?: (saved: unknown, current: S) => S } };
}

/**
 * Take over at once what another tab changes, for settings one tab acts on for
 * all of them (notifications, sharing a position) and the few every tab should
 * show alike. `keys`: the saved settings to follow; the rest stay this tab's own.
 */
export function followOtherTabs<S extends object>(store: FollowingStore<S>, keys: readonly (keyof S)[]) {
  if (typeof window === "undefined") return;
  // No storage, nothing to follow.
  const { name, merge } = store.persist?.getOptions() ?? {};
  if (!name || !merge) return;
  window.addEventListener("storage", (e) => {
    if (e.key !== name) return;
    let saved: unknown;
    try {
      saved = (JSON.parse(localStorage.getItem(name) ?? "null") as { state?: unknown } | null)?.state;
    } catch {
      /* unreadable: keep what this tab has */
    }
    if (!saved) return;
    const now = store.getState();
    // Through the store's own checks, like anything read from storage.
    const checked = merge(saved, now);
    const patch: Partial<S> = {};
    for (const k of keys) if (!sameJson(checked[k], now[k])) patch[k] = checked[k];
    if (Object.keys(patch).length) store.setState(patch);
  });
}
