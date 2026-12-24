import { create } from "zustand";
import type { RadarFrame } from "@/lib/radar/frames";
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
  /** It is up, but most of what's on screen is NOAA's map, */
  | "partly"
  /** or as good as all, */
  | "little"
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
  /** or because the connection is slow, */
  | "slow"
  /** the server doesn't have it, */
  | "missing"
  /** or this device can't draw it. */
  | "unable";

export interface OwnMap {
  state: OwnMapState;
  /** When the scans on screen began. */
  times: readonly number[];
  /** The time of the frame they're shown in, and the moment they're shown for: on the newest frame it's a little later. */
  frame: number;
  at: number;
  /** What to add to this device's clock to get the right time. */
  clock: number;
  /** The place pointed at or tapped: what ours says there, "noaa" where NOAA's map shows. */
  reading: JoinedReading | "noaa" | null;
}

const NOTHING: OwnMap = { state: "off", times: [], frame: 0, at: 0, clock: 0, reading: null };

export const useOwnMap = create<OwnMap>()(() => NOTHING);

const same = (a: OwnMap["reading"], b: OwnMap["reading"]) =>
  a === b || (!!a && !!b && a !== "noaa" && b !== "noaa" && a.dbz === b.dbz && a.radar === b.radar && a.time === b.time);

/** Only what changed is told: this is called with every move of the pointer. */
export function setOwnMap(next: Partial<OwnMap>) {
  const now = useOwnMap.getState();
  const times = next.times && next.times.join() === now.times.join() ? now.times : (next.times ?? now.times);
  const reading = next.reading === undefined || same(next.reading, now.reading) ? now.reading : next.reading;
  const { state = now.state, frame = now.frame, at = now.at, clock = now.clock } = next;
  if (state !== now.state || times !== now.times || frame !== now.frame || at !== now.at || clock !== now.clock || reading !== now.reading) useOwnMap.setState({ state, times, frame, at, clock, reading });
}

export const clearOwnMap = () => useOwnMap.setState(NOTHING);

/** Ours is on the map, however much of it: the value at a place is there to read. */
export const isUp = (state: OwnMapState) => state === "shown" || state === "partly" || state === "little";

/**
 * Whose map it is to be called, by how much of the screen is ours (0 to 1). Between a third and two fifths it stays what
 * it was, or the words would change with every frame of a loop.
 */
export function calledBy(share: number, before: OwnMapState): "shown" | "partly" | "little" {
  if (share < 0.03) return "little";
  return share < (before === "shown" ? 1 / 3 : 0.4) ? "partly" : "shown";
}

/** A frame as it is on screen: while our own map is up its time is that of our scans, newer than NOAA's picture under them. */
export function frameOnScreen(f: RadarFrame, own: Pick<OwnMap, "state" | "frame" | "at">): RadarFrame {
  return own.state === "shown" && !f.forecast && own.frame === f.time && own.at > f.time ? { ...f, time: own.at, approximate: false } : f;
}
