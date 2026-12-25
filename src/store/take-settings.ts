"use client";

/** Taking in settings from elsewhere: a file, another device. */
import { type PersistStorage } from "zustand/middleware";
import { unsaved, type TakingStore } from "./shared-storage";

/** Whether something changed on this page that only the page itself still knows. */
export const hasUnsaved = (): boolean => unsaved.size > 0;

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
