import { create } from "zustand";
import type { MapStyle } from "@/lib/map/style";

/**
 * What the 3D button on the radar map did: buildings stand up for this visit. Not one of the map's settings: it isn't
 * saved, the next opening is as those say, and the picture on air never takes it.
 */
export const useVisit3d = create<{ on: boolean }>()(() => ({ on: false }));

/** The map's look with that. The same function every time, as MapView's `restyle` needs. */
export const inVisit = (style: MapStyle): MapStyle => ({ ...style, buildings3d: true });
