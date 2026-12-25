"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cleanLayers, layerOf, nextName, renamed, saveProblem, type SavedLayer, type SaveProblem } from "@/lib/pro/layers/saved";
import { sharedSettings } from "./shared-storage";

/**
 * People's own radar layers (lib/pro/layers), kept on this device and, for
 * who's signed in with sync on, on their account (lib/sync/settings.ts).
 */
export type Saved = { ok: true; id: string } | { ok: false; why: SaveProblem };

interface LayerStore {
  layers: SavedLayer[];
  /** Keeps a new layer, at the end of the list. */
  add: (code: string) => Saved;
  /** Changes one. A layer that was deleted in the meantime (in another window) is kept as a new one. */
  save: (id: string, code: string) => Saved;
  /** A second one like it, right behind it, with the next free name. */
  copy: (id: string) => Saved;
  /** Deletes one. What it gives back puts it in its place again. */
  remove: (id: string) => () => Saved;
}

export const useLayerStore = create<LayerStore>()(
  persist(
    (set, get) => {
      /** Keeps `layers`, or says why not and changes nothing. */
      const keep = (layers: SavedLayer[], id: string): Saved => {
        const why = saveProblem(layers);
        if (why) return { ok: false, why };
        const before = get().layers;
        try {
          set({ layers });
        } catch {
          // The storage is full, or this browser has it off.
          try {
            set({ layers: before });
          } catch {
            /* what's saved is still the list from before */
          }
          return { ok: false, why: "storage" };
        }
        return { ok: true, id };
      };
      const put = (layer: SavedLayer, at = get().layers.length) => keep(get().layers.toSpliced(at, 0, layer), layer.id);
      return {
        layers: [],
        add: (code) => put(layerOf(code)),
        save: (id, code) => {
          const old = get().layers.find((l) => l.id === id);
          return old ? keep(get().layers.map((l) => (l === old ? layerOf(code, id, old.name) : l)), id) : put(layerOf(code, id));
        },
        copy: (id) => {
          const { layers } = get();
          const at = layers.findIndex((l) => l.id === id);
          const l = layers[at];
          if (!l) return { ok: false, why: "storage" };
          return put(layerOf(renamed(l.code, nextName(l.name, layers.map((x) => x.name))), undefined, l.name), at + 1);
        },
        remove: (id) => {
          const { layers } = get();
          const at = layers.findIndex((l) => l.id === id);
          const l = layers[at];
          if (l) keep(layers.filter((x) => x !== l), id);
          return () => (l && !get().layers.some((x) => x.id === id) ? put(l, at) : { ok: true, id });
        },
      };
    },
    sharedSettings({
      name: "stormcentral:radar-layers:v1",
      version: 1,
      // `keep` says so when there's no room.
      tells: true,
      partialize: ({ layers }) => ({ layers }),
      // Saves of any version are looked through the same way.
      migrate: (saved) => saved as LayerStore,
      merge: (saved, current) => ({ ...current, layers: cleanLayers((saved as Partial<LayerStore> | null)?.layers) }),
    }),
  ),
);

// Another window changed them: use that here too, so this window's next save doesn't bring the old ones back.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === useLayerStore.persist.getOptions().name) void useLayerStore.persist.rehydrate();
  });
}
