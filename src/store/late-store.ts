"use client";

import { useEffect, useSyncExternalStore } from "react";
import { untilThere } from "@/lib/until-there";

/*
 * Stores that most visits do without, like the sharing of a position. Their code comes with the part that uses them, or
 * at the start for who has something going on in them. Each reads what's saved as its code arrives, and says here that
 * it has.
 */

interface RestorableStore {
  persist?: { rehydrate: () => unknown };
  setState: (partial: { hydrated: boolean }) => unknown;
}

/** Restores a store's saved settings. With no storage, zustand gives it no persist API: it keeps its defaults and counts as restored, so the app still renders. */
export function restore(store: RestorableStore) {
  if (store.persist) void store.persist.rehydrate();
  else store.setState({ hydrated: true });
}

const here = new Map<string, unknown>();
const told = new Set<() => void>();
const listen = (fn: () => void) => {
  told.add(fn);
  return () => void told.delete(fn);
};

/** For the last line of such a store: `parts` is what `useLate` gives to those who wait for it. */
export function arrived(name: string, store: RestorableStore, parts: unknown) {
  // While the page takes over the server's markup, zustand shows it the defaults.
  if (typeof window !== "undefined") restore(store);
  here.set(name, parts);
  told.forEach((fn) => fn());
}

export interface Late {
  /** Where its settings are saved. */
  name: string;
  load: () => Promise<unknown>;
  /** Whether what's saved there needs its code now. */
  needed: (saved: string) => boolean;
}

/** What lies in storage under a name; null when nothing does, when site data is blocked, or when the browser can't read its own file (a damaged one). */
export const savedIn = (name: string): string | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(name);
  } catch {
    return null;
  }
};

/** Gets the code for who needs it, until it's there. */
function bring({ name, load, needed }: Late, saved: string | null) {
  if (saved && needed(saved) && !here.has(name)) void untilThere(load)();
}

/** Whether its code is needed and not here yet. */
export const isComing = ({ name, needed }: Late): boolean => {
  const saved = here.has(name) ? null : savedIn(name);
  return !!saved && needed(saved);
};

/** What the store gave to `arrived`, once its code is here. */
export function useLate<T>(late: Late): T | undefined {
  const parts = useSyncExternalStore(listen, () => here.get(late.name) as T | undefined, () => undefined);
  useEffect(() => {
    if (parts) return;
    bring(late, savedIn(late.name));
    // Another tab changed them.
    const onStorage = (e: StorageEvent) => e.key === late.name && bring(late, e.newValue);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [late, parts]);
  return parts;
}

const never = () => () => {};
/** A value out of a store that may not be here yet: `without`, until it is. */
export const useFrom = <S, V>(store: { subscribe: (fn: () => void) => () => void; getState: () => S } | undefined, select: (s: S) => V, without: V): V =>
  useSyncExternalStore(store?.subscribe ?? never, () => (store ? select(store.getState()) : without), () => without);
