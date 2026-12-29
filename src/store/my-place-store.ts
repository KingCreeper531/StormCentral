"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MyPlace } from "@/lib/alerting/my-place";
import { cleanLocation } from "./app-store";
import { restore } from "./late-store";
import { followOtherTabs, sharedSettings } from "./shared-storage";

/**
 * The place somebody is warned for (lib/alerting/my-place). This device's own: under a key of its own, not among the
 * notification settings, which are synced with the account, also by a page or a device from before this.
 */
export interface MyPlaceState {
  /** From when warnings were turned on. */
  home?: MyPlace;
  /** The town on the screen is watched too. Undefined until that's decided: it was, before there was a place of one's own. */
  follow?: boolean;
}

/** What is saved, checked: a place without a spot would be watched nowhere, and our server refuses its square. */
function cleanHome(v: unknown): MyPlace | undefined {
  const place = cleanLocation(v);
  if (!place || place.source === "default") return undefined;
  const { at, adopted } = v as Partial<MyPlace>;
  const { name, lat, lon, country, source } = place;
  return { name, lat, lon, ...(typeof country === "string" && { country }), source, at: Number.isFinite(at) ? at! : 0, ...(adopted === true && { adopted }) };
}

export const useMyPlaceStore = create<MyPlaceState>()(
  persist(
    (): MyPlaceState => ({ home: undefined, follow: undefined }),
    sharedSettings({
      name: "stormcentral:my-place",
      version: 1,
      skipHydration: true,
      partialize: (s) => ({ home: s.home, follow: s.follow }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<MyPlaceState>;
        return { ...current, home: cleanHome(p.home), follow: typeof p.follow === "boolean" ? p.follow : undefined };
      },
    }),
  ),
);

followOtherTabs(useMyPlaceStore, ["home", "follow"]);
if (typeof window !== "undefined") restore({ persist: useMyPlaceStore.persist, setState: () => {} });
