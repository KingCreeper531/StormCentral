export interface SavedStore {
  /** Missing where nothing can be saved. */
  persist?: { rehydrate: () => unknown };
  setState: (partial: object) => unknown;
  subscribe: (heard: () => void) => () => void;
}

/**
 * The saved settings of the controls and the picture's window. Each window has
 * a copy and writes it down whole, so one that wasn't told of the other's
 * change would put the old settings back over it.
 */
export function savedStores<K extends string>(stores: Record<K, SavedStore>) {
  const keys = Object.keys(stores) as K[];
  /** What's read now was changed in the other window: that needn't be said back. */
  let reading = false;
  return {
    keys,
    /** Writes the settings down as they are here: another tab of the app may have saved its own since. */
    keep: () => keys.filter((k) => stores[k].persist).map((k) => (stores[k].setState({}), k)),
    /** Hears which of these were changed in this window, once that's written down (a store tells before it writes). */
    listen(which: readonly K[], changed: (key: K) => void): () => void {
      const offs = which.map((k) => stores[k].subscribe(() => !reading && queueMicrotask(() => changed(k))));
      return () => offs.forEach((off) => off());
    },
    /** The other window saved these. */
    read(key: string) {
      if (!Object.hasOwn(stores, key)) return;
      reading = true;
      try {
        void stores[key as K].persist?.rehydrate();
      } finally {
        reading = false;
      }
    },
  };
}
