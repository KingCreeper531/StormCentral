"use client";

import { createJSONStorage, type PersistOptions } from "zustand/middleware";
import { mergeChanges, sameJson } from "@/lib/merge";

/**
 * persist's options for settings that several open tabs or windows write to.
 * Each keeps them in memory, so a plain save would put back everything another
 * tab has changed since: here every save writes only what this tab changed
 * itself, over what is stored by then.
 */
export function sharedSettings<S, P>(options: PersistOptions<S, P> & Required<Pick<PersistOptions<S, P>, "partialize" | "merge">>): PersistOptions<S, P> {
  const { partialize, merge } = options;
  // None when site data is blocked: the store then runs on its defaults.
  const json = createJSONStorage<P>(() => localStorage);
  if (!json) return { ...options, storage: undefined };
  /**
   * This tab's settings as last loaded or saved: whatever differs from them is its own change. Taken after the store's
   * checks and defaults, or a setting that wasn't stored yet would count as this tab's choice.
   */
  let mine: P | undefined;
  let loading = false;
  /** What is stored now, or null when there is nothing to join with. */
  const stored = (name: string, version?: number): P | null => {
    try {
      const other = json.getItem(name) as Awaited<ReturnType<typeof json.getItem>>;
      return other && other.version === version ? other.state : null;
    } catch {
      return null; // Unreadable.
    }
  };
  return {
    ...options,
    storage: {
      ...json,
      getItem: (name) => {
        const saved = json.getItem(name);
        loading = true;
        return saved;
      },
      setItem: (name, value) => {
        const theirs = mine === undefined ? null : stored(name, value.version);
        json.setItem(name, theirs ? { ...value, state: mergeChanges(mine, value.state, theirs, "mine") } : value);
        // Only now: a change that couldn't be saved (no room) goes with the next save.
        mine = value.state;
      },
    },
    merge: (saved, current) => {
      const state = merge(saved, current);
      // Not when followOtherTabs only checks another tab's settings with it.
      if (loading) mine = partialize(state);
      loading = false;
      return state;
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
