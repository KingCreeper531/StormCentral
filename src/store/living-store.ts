import { create } from "zustand";
import type { PlaceZone } from "@/lib/clock";
import type { LookName } from "@/lib/living/looks";
import type { Level } from "@/lib/living/now";

/** What of the living map is really on the map, and of when. Null: it can't be had now, or what is there is too old. Undefined: it's on its way. */
export interface Drawn {
  snow: number | null | undefined;
  wet: number | null | undefined;
  green: number | null | undefined;
  /** The oldest reading that is drawn. */
  rivers: number | null;
}
interface LivingState {
  /** No `drawn`: nothing has been tried yet. */
  drawn: Drawn | null;
  /** This device saves data, or its battery is nearly empty. */
  resting: boolean;
  /** This device couldn't keep up with it while the map moved (lib/map/frame-budget). */
  slow: boolean;
  /** The place's time zone, for the times. */
  timeZone: PlaceZone;
  /** What of it is in view. `close`: near enough for rivers. `home`: some of the 48 states is. */
  view: { look: LookName; night: number; rivers: readonly Level[]; close: boolean; home: boolean; lights: boolean; /** No snow and no lights, as the radar's own colors are grays now. */ grays: boolean; /** Something lies over all of it. */ field: boolean } | null;
}
export const NOT_THERE: LivingState = { drawn: null, resting: false, slow: false, timeZone: undefined, view: null };
export const useLivingStore = create<LivingState>()(() => NOT_THERE);
