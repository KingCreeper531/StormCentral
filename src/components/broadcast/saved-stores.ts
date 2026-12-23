import type { SavedState } from "@/lib/broadcast/link";
import { takeSettings, type TakingStore } from "@/store/shared-storage";

/** `persist` is missing where nothing can be saved. */
export interface SavedStore extends TakingStore {
  getState: () => unknown;
  subscribe: (heard: () => void) => () => void;
}

/**
 * The saved settings of the controls and the picture's window. Each window has
 * a copy, and saves only what was changed in it (store/shared-storage.ts), so
 * what is stored can also be another tab's: another place, another map. The
 * two therefore hand each other their own copy instead of reading it there.
 */
export function savedStores<K extends string>(stores: Record<K, SavedStore>) {
  const keys = (Object.keys(stores) as K[]).filter((k) => stores[k].persist);
  /** What's taken over now was changed in the other window: that needn't be said back. */
  let taking = false;
  const copy = (key: K): SavedState => {
    const state = stores[key].getState() as never;
    return { key, state: stores[key].persist!.getOptions().partialize?.(state) ?? state };
  };
  return {
    keys,
    /** All of them, as they are in this window. */
    all: () => keys.map(copy),
    /** Hears which of these were changed in this window. */
    listen(which: readonly K[], changed: (key: string, state: unknown) => void): () => void {
      const tell = (k: K) => {
        const { key, state } = copy(k);
        changed(key, state);
      };
      const offs = which.filter((k) => keys.includes(k)).map((k) => stores[k].subscribe(() => !taking && queueMicrotask(() => tell(k))));
      return () => offs.forEach((off) => off());
    },
    /** The other window's copy of these. */
    take(key: string, state: unknown) {
      if (!(keys as string[]).includes(key)) return;
      taking = true;
      try {
        const store = stores[key as K];
        // Without one from a window that still has an older version of the page open: what is stored, then.
        if (state === undefined) void store.persist!.rehydrate();
        else takeSettings(store, state);
      } finally {
        taking = false;
      }
    },
  };
}
