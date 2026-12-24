/**
 * What the note on a map zoomed in to its streets says: how old the scan on screen is, and that radar isn't exact to a
 * street. The map draws streets and houses there, far finer than the radar sees.
 */
import type { PlaceZone } from "../clock";
import type { Translator } from "../i18n/core";
import { untilIn } from "../weather/view";
import type { RadarFrame } from "./frames";

/** Shown from this zoom on: a spot of the national picture is wider than several blocks of houses there. */
export const SCAN_NOTE_ZOOM = 14;
/**
 * About how wide one spot is. NOAA's national picture has a value every 0.01 degrees, about 1 km. One radar's beam is
 * half a degree to a degree wide: that is 1 km some 60 to 120 km out, and more beyond.
 */
export const SPOT_KM = 1;
/** The HRRR model's own grid. */
export const MODEL_SPOT_KM = 3;

/** The frame on screen, as the note needs it. */
export type NotedFrame = Pick<RadarFrame, "time" | "approximate" | "forecast" | "nowcast">;

export interface ScanMoment {
  now: number;
  timeZone: PlaceZone;
  /** Looking back at a past date: an age would count from the moment looked at. */
  archived: boolean;
}

/** "Scan 4 min ago." */
export function scanAge(f: NotedFrame, moment: ScanMoment, t: Translator): string {
  // Spanish times end in a full stop of their own: "2:40 p.m."
  return age(f, moment, t).replace(/\.\.$/, ".");
}

function age(f: NotedFrame, { now, timeZone, archived }: ScanMoment, t: Translator): string {
  // The clock alone: the time bar has the day.
  const time = untilIn(timeZone, f.time, f.time, t);
  if (f.nowcast) return t("Our forecast for {time}, not a scan.", { time });
  if (f.forecast) return t("Model forecast for {time}, not a scan.", { time });
  if (archived) return t("Scan from {time}.", { time });
  const m = Math.round((now - f.time) / 60_000);
  if (m < 1) return t("Scan less than a minute ago.");
  if (m >= 60) return t("Scan {h} h {m} min ago.", { h: Math.floor(m / 60), m: m % 60 });
  return f.approximate ? t("Scan about {n} min ago.", { n: m }) : t("Scan {n} min ago.", { n: m });
}

/** "Radar isn't exact to a street: a spot is about 0.6 mi wide." `size` writes kilometers in the person's units. */
export function spotWords(f: NotedFrame, oneRadar: boolean, size: (km: number) => string, t: Translator): string {
  if (f.forecast && !f.nowcast) return t("It isn't exact to a street: a spot is about {distance} wide.", { distance: size(MODEL_SPOT_KM) });
  const distance = size(SPOT_KM);
  return oneRadar
    ? t("Radar isn't exact to a street: a spot can be {distance} wide or more.", { distance })
    : t("Radar isn't exact to a street: a spot is about {distance} wide.", { distance });
}

/** The same in the few words a phone's map has room for: "Exact to ~0.6 mi, not a street." */
export const spotWordsBrief = (f: NotedFrame, size: (km: number) => string, t: Translator): string =>
  t("Exact to ~{distance}, not a street.", { distance: size(f.forecast && !f.nowcast ? MODEL_SPOT_KM : SPOT_KM) });
