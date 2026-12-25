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
  | { is: "shown"; time: number; /** Over the ground: its top, and how high its heaviest rain goes (null: none that heavy). */ heightKm: number; heavyKm: number | null; more: boolean; awayKm: number; blindKm: number; /** When a newer one is there. */ newer: number | null };

export const useStorm3d = create<{
  cell: Storm3dCell | null;
  state: Storm3dState;
  /** The scan that may be loaded, by its time. On a phone each one is asked for. */
  wanted: number | null;
  /** What lies between the beams is worked out and drawn too. */
  filled: boolean;
  /** This device's graphics can't draw it. */
  broken: boolean;
}>(() => ({ cell: null, state: { is: "looking" }, wanted: null, filled: true, broken: false }));

export const showStorm3d = (cell: Storm3dCell) => useStorm3d.setState({ cell, state: { is: "looking" }, wanted: null, broken: false });
export const closeStorm3d = () => useStorm3d.setState({ cell: null, state: { is: "looking" }, wanted: null });
