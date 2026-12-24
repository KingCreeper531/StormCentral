import { create } from "zustand";
import type { JoinedReading } from "@/lib/radar/joined-view";

/**
 * What the radar map shows of our own radar map (Experiment) right now, for the words around it. Set by
 * JoinedRadarLayer, read by the legend and the line at the foot of the map; not saved.
 */
export type OwnMapState =
  /** Not asked for, or nothing to say about it (a forecast is on screen). */
  | "off"
  /** Its first scans are on their way. */
  | "loading"
  | "shown"
  /** NOAA's map is on screen instead, because: the map isn't zoomed in far enough, */
  | "far"
  /** its radars don't see what's on screen, */
  | "outside"
  /** that is in the West, where it's off, */
  | "west"
  /** its newest scans are too old, or can't be loaded, */
  | "old"
  /** its scans don't go back as far as this frame, */
  | "past"
  /** only the newest frame has it, to save data, */
  | "saving"
  /** the server doesn't have it, */
  | "missing"
  /** or this device can't draw it. */
  | "unable";

interface OwnMap {
  state: OwnMapState;
  /** When the scans on screen began. */
  times: readonly number[];
  /** Their storms were moved to the present second. */
  moved: boolean;
  /** The place pointed at or tapped: what ours says there, "noaa" where NOAA's map shows. */
  reading: JoinedReading | "noaa" | null;
}

const NOTHING: OwnMap = { state: "off", times: [], moved: false, reading: null };

export const useOwnMap = create<OwnMap>()(() => NOTHING);

const same = (a: OwnMap["reading"], b: OwnMap["reading"]) =>
  a === b || (!!a && !!b && a !== "noaa" && b !== "noaa" && a.dbz === b.dbz && a.radar === b.radar && a.time === b.time && Math.round(a.moved) === Math.round(b.moved));

/** Only what changed is told: this is called with every move of the pointer. */
export function setOwnMap(next: Partial<OwnMap>) {
  const now = useOwnMap.getState();
  const times = next.times && next.times.join() === now.times.join() ? now.times : (next.times ?? now.times);
  const reading = next.reading === undefined || same(next.reading, now.reading) ? now.reading : next.reading;
  const state = next.state ?? now.state;
  const moved = next.moved ?? now.moved;
  if (state !== now.state || times !== now.times || moved !== now.moved || reading !== now.reading) useOwnMap.setState({ state, times, moved, reading });
}

export const clearOwnMap = () => useOwnMap.setState(NOTHING);
