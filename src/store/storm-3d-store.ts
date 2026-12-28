import { create } from "zustand";

/** The storm somebody asked to see in 3D over the map (components/radar/storm-3d.tsx). */
export interface Storm3dCell {
  id: string;
  lat: number;
  lon: number;
  /** The radar that found it: "KTLX". */
  icao: string;
}

/** `mb`: the size of the scan's file. `time`: when the scan began, epoch ms. */
export type Storm3dState =
  | { is: "looking" }
  | { is: "asking"; mb: number; time: number }
  | { is: "loading"; mb: number; time: number }
  | { is: "empty"; mb: number; time: number }
  | { is: "failed" }
  | { is: "none" }
  | { is: "shown"; time: number; /** Over the ground under it: its top, and how high its heaviest rain goes (null: none that heavy). */ heightKm: number; heavyKm: number | null; more: boolean; awayKm: number; blindKm: number; /** When a newer one is there. */ newer: number | null };

export const useStorm3d = create<{
  cell: Storm3dCell | null;
  state: Storm3dState;
  /** The scan that may be loaded, by its time. On a phone each one is asked for. */
  wanted: number | null;
  /** What lies between the beams is worked out and drawn too. */
  filled: boolean;
  /** This device's graphics can't draw it. */
  broken: boolean;
  /** The storm is in the picture. Where it isn't, the map is the flat radar's again: without it the place there would look dry. */
  inView: boolean;
  /** The map it stands on, while it's drawn or on its way: that one tilts, without 3D terrain, whose ground can be drawn higher than it is. */
  map?: object;
  /** The view from before it was opened. Kept through a change of the map's look or lost graphics, which build the map anew. */
  before?: object;
  /** Whose scan it is and when, for the legend, in the page's language. */
  says: string;
}>(() => ({ cell: null, state: { is: "looking" }, wanted: null, filled: true, broken: false, inView: false, says: "" }));

/** The storm stands in for the flat radar: that's put away, and the loop waits. */
export const standsAlone = (s: { state: Storm3dState; inView: boolean }) => s.state.is === "shown" && s.inView;

export const showStorm3d = (cell: Storm3dCell) => useStorm3d.setState({ cell, state: { is: "looking" }, wanted: null, broken: false, inView: false });
export const closeStorm3d = () => useStorm3d.setState({ cell: null, state: { is: "looking" }, wanted: null, inView: false });
