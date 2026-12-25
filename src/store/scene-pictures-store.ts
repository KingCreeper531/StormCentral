"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { deviceStorage } from "./shared-storage";

/**
 * A small picture of each scene's map as it was last on screen, for the
 * buttons that pick them. Only a help for the eye: on this device, apart from
 * the settings, and gone without harm.
 */
interface ScenePictures {
  pictures: Record<string, { url: string; at: number }>;
  setPicture: (id: string, url: string, scenes: readonly { id: string }[]) => void;
}

/** A picture this size is about 10 kB. */
export const PICTURE = { w: 256, h: 144 } as const;
const MAX_CHARS = 60_000;

export const useScenePictures = create<ScenePictures>()(
  persist(
    (set) => ({
      pictures: {},
      setPicture: (id, url, scenes) =>
        set((s) => {
          if (url.length > MAX_CHARS) return {};
          // The deleted scenes' ones go at the same time.
          const kept = Object.entries(s.pictures).filter(([k]) => k !== id && scenes.some((x) => x.id === k));
          return { pictures: { ...Object.fromEntries(kept), [id]: { url, at: Date.now() } } };
        }),
    }),
    {
      name: "stormcentral:scene-pictures:v1",
      version: 1,
      storage: deviceStorage(),
      partialize: ({ pictures }) => ({ pictures }),
      merge: (persisted, current) => {
        const p = (persisted as Partial<ScenePictures> | undefined)?.pictures;
        const ok = Object.entries(p && typeof p === "object" ? p : {}).filter(([, v]) => typeof v?.url === "string" && v.url.startsWith("data:image/") && v.url.length <= MAX_CHARS && Number.isFinite(v.at));
        return { ...current, pictures: Object.fromEntries(ok) };
      },
    },
  ),
);
