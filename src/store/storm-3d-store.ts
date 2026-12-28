import type { PaddingOptions } from "maplibre-gl";
import { create } from "zustand";
import type { Level2Volume } from "@/lib/pro/nexrad/aws";
import type { LatLon } from "@/lib/geo";
import type { Top } from "@/lib/pro/volume-over-map";

/** The storm somebody asked to see in 3D over the map (components/radar/storm-3d.tsx). */
export interface Storm3dCell {
  id: string;
  lat: number;
  lon: number;
  /** When it was there, epoch ms, and how it moves: a scan of another time shows it elsewhere (storm-3d-rules: placeAt). */
  time?: number;
  motion?: { fromDeg: number; speedKt: number } | null;
  /** The radar that found it: "KTLX". */
  icao: string;
  /** A storm of the archive: its name, in the page's language, and the moment the time bar stood at. It never passes for now: whatever shows it says "Replay" and the date. */
  replay?: { name: string; at: number };
}

/** `mb`: the size of the scan's file. `time`: when the scan began, epoch ms. */
export type Storm3dState =
  | { is: "looking" }
  | { is: "asking"; mb: number; time: number }
  | { is: "loading"; mb: number; time: number }
  | { is: "empty"; mb: number; time: number }
  | { is: "failed" }
  | { is: "none" }
  | { is: "old"; time: number; newer: Level2Volume | null }
  | { is: "shown"; time: number; /** Over the ground under it: its top, and how high its heaviest rain goes (null: none that heavy), and whether they may go on above that. */ height: Top; heavy: Top | null; /** No: nothing is where the storm should be, and `height` is of all that's shown. */ own: boolean; /** The ground's height isn't known: all of them are over the sea. */ overSea: boolean; /** The middle of what's shown, where the storm was at the scan's time. */ at: LatLon; /** So far it has likely gone since, km; null while that's not worth a word, NaN when nobody knows. */ movedKm: number | null; awayKm: number; blindKm: number; newer: Level2Volume | null };

/** A map's view. */
interface View {
  center: { lng: number; lat: number };
  zoom: number;
  bearing: number;
  pitch: number;
  padding: PaddingOptions;
}

export const useStorm3d = create<{
  cell: Storm3dCell | null;
  state: Storm3dState;
  /** The scan that may be loaded. Itself and not its time: the list of them only has the last few. On a phone each one is asked for. */
  wanted: Level2Volume | null;
  /** What lies between the beams is worked out and drawn too. */
  filled: boolean;
  /** This device's graphics can't draw it. */
  broken: boolean;
  /** The storm is in the picture. Where it isn't, the map is the flat radar's again: without it the place there would look dry. */
  inView: boolean;
  /** Too near to see it as a whole: right under it or in it, or it's far larger than the picture. Then only its outline stays, and the flat radar is back. */
  near: "under" | "close" | null;
  /** Back to where all of it is in the picture. */
  moveBack?: () => void;
  /** The map it stands on, while it's drawn or on its way: that one tilts, without 3D terrain, whose ground can be drawn higher than it is. */
  map?: object;
  /** What was there when it was opened (storm-3d-rules: Around): only what has come since ends it, also over a map that was built anew. */
  opened?: { place: LatLon; red: string | null; archiveAt: number | null };
  /** The view from before it was opened. Kept through a change of the map's look or lost graphics, which build the map anew. */
  before?: View;
  /** Whose scan it is and when, for the legend, in the page's language. */
  says: string;
}>(() => ({ cell: null, state: { is: "looking" }, wanted: null, filled: true, broken: false, inView: false, near: null, says: "" }));

/** The storm stands in for the flat radar: that's put away, and the loop waits. */
export const standsAlone = (s: { state: Storm3dState; inView: boolean; near: unknown }) => s.state.is === "shown" && s.inView && !s.near;

export const showStorm3d = (cell: Storm3dCell) => useStorm3d.setState((s) => ({ before: s.cell ? s.before : undefined, opened: undefined, cell, state: { is: "looking" }, wanted: null, broken: false, inView: false, near: null }));
export const closeStorm3d = () => useStorm3d.setState({ cell: null, state: { is: "looking" }, wanted: null, inView: false, near: null });

/** A flat picture further than this from the storm's scan isn't laid under it, however pale: rain moves on. */
const SAME_MS = 10 * 60_000;
export const sameTime = (a: number, b: number) => Math.abs(a - b) <= SAME_MS;

/** The view to come back to: the storm's own is no view of the radar, and a map that can't tilt or turn couldn't leave it. */
export const viewToKeep = (map: { getCenter: () => { lng: number; lat: number }; getZoom: () => number; getBearing: () => number; getPitch: () => number; getPadding: () => View["padding"] }): View =>
  useStorm3d.getState().before ?? { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: map.getPadding() };
