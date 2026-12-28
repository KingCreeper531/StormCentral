import { create } from "zustand";
import type { MapRadarId } from "@/lib/radar/intl";

/** What became of the picture another country's radar should be showing now. "failed": the map is empty there, which mustn't pass for dry. */
export type PictureState = "none" | "loading" | "failed" | "in";

/** From the layer that draws them (map/layers/intl-radar-part.tsx) to the note that tells of them (radar/own-radar-note.tsx). */
export const useAbroad = create<{ states: Partial<Record<MapRadarId, PictureState>>; tell: (id: MapRadarId, state: PictureState) => void }>((set) => ({
  states: {},
  tell: (id, state) => set((s) => (s.states[id] === state ? s : { states: { ...s.states, [id]: state } })),
}));
