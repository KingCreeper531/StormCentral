"use client";

import { createJSONStorage, type PersistOptions, type PersistStorage } from "zustand/middleware";
import { saveHere } from "@/lib/make-room";
import { mergeChanges, sameJson } from "@/lib/merge";

/** The stores whose last change found no room. */
const unsaved = new Set<string>();
/** Whether something changed on this page that only the page itself still knows. */
export const hasUnsaved = (): boolean => unsaved.size > 0;

/**
 * The stores of `sharedSettings` that haven't read what's saved yet. Until they do, they hold only the defaults: saved
 * then, those would go over the place and everything else the person chose, for every tab and for good.
 */
const unread = new Set<string>();

/**
 * This device's storage for a store. None when site data is blocked: the store then runs on its defaults.
 *
 * With no room left at all, a change holds for this visit and goes with the next save. Thrown on, it would come out of
 * the store's `set` and take down the page that changed something, with the warnings on it. `tells`: for a store that
 * catches that itself and says so.
 */
export function deviceStorage<P>(tells?: boolean): PersistStorage<P> | undefined {
  const json = createJSONStorage<P>(() => localStorage);
  return (
    json && {
      ...json,
      // False: not saved.
      setItem: (name, value) => {
        try {
          saveHere(name, JSON.stringify(value));
          unsaved.delete(name);
        } catch (err) {
          unsaved.add(name);
          if (tells) throw err;
          return false;
        }
      },
    }
  );
}

/**
 * persist's options for settings that several open tabs or windows write to.
 * Each keeps them in memory, so a plain save would put back everything another
 * tab has changed since: here every save writes only what this tab changed
 * itself, over what is stored by then.
 *
 * `upgrade`: settings an older version stored, as this one stores them, for a
 * store whose `merge` reads those differently. A save would otherwise mix the
 * two, and the next visit couldn't tell which it has.
 * `tells`: a save that fails is thrown on (`deviceStorage`).
 */
export function sharedSettings<S, P>({ upgrade = (saved) => saved, tells, ...options }: PersistOptions<S, P> & Required<Pick<PersistOptions<S, P>, "partialize" | "merge">> & { upgrade?: (saved: P) => P; tells?: boolean }): PersistOptions<S, P> {
  const { partialize, merge } = options;
  const json = deviceStorage<P>(tells);
  if (!json) return { ...options, storage: undefined };
  /**
   * This tab's settings as last loaded or saved: whatever differs from them is its own change. Taken after the store's
   * checks and defaults, or a setting that wasn't stored yet would count as this tab's choice.
   */
  let mine: P | undefined;
  let loading = false;
  unread.add(options.name);
  /** What is stored now, or null when there is nothing to join with. */
  const stored = (name: string, version?: number): P | null => {
    try {
      const other = json.getItem(name) as Awaited<ReturnType<typeof json.getItem>>;
      return other && other.version === version ? upgrade(other.state) : null;
    } catch {
      return null; // Unreadable.
    }
  };
  return {
    ...options,
    storage: {
      ...json,
      getItem: (name) => {
        // Also when it can't be read: there is nothing to keep then.
        unread.delete(name);
        const saved = json.getItem(name);
        loading = true;
        return saved;
      },
      setItem: (name, value) => {
        if (unread.has(name)) return;
        const theirs = mine === undefined ? null : stored(name, value.version);
        const saved = json.setItem(name, theirs ? { ...value, state: mergeChanges(mine, value.state, theirs, "mine") } : value);
        // A change that couldn't be saved (no room) goes with the next save.
        if (saved !== false) mine = value.state;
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

/** What a store's `persist` says of itself, whatever it holds. */
export interface TakingStore {
  persist?: {
    getOptions(): { storage?: { [K in keyof PersistStorage<unknown>]: (name: string, value: never) => unknown }; version?: number; partialize?: (state: never) => unknown };
    setOptions(o: object): void;
    rehydrate(): unknown;
  };
}

/**
 * Takes over another window's copy of these settings (`partialize`d), as if
 * they had just been loaded: through the store's own checks, with nothing
 * written, and none of it counting as changed in this window.
 */
export function takeSettings(store: TakingStore, state: unknown) {
  const { persist } = store;
  const { storage, version = 0 } = persist?.getOptions() ?? {};
  if (!persist || !storage) return;
  persist.setOptions({
    storage: {
      ...storage,
      getItem: (name: string) => {
        // So that sharedSettings knows it's a load.
        void (storage as PersistStorage<unknown>).getItem(name);
        return { state, version };
      },
    },
  });
  try {
    // At once: this storage answers without a promise.
    void persist.rehydrate();
  } finally {
    persist.setOptions({ storage });
  }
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
    // A tab that is only opening reads it all in a moment.
    if (e.key !== name || unread.has(name)) return;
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
