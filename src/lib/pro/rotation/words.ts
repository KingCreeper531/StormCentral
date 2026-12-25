/**
 * What the picture of a storm's rotation may say (trial-3d/rotation/RULES.md). A radar sees rotation, not the tornado, so
 * "tornado" is only said when the National Weather Service says it is there, or when its debris is seen, and then which.
 */
import { beamAt, FT_PER_KM, KM_PER_MILE } from "./beam";

/** The newest wording of a Tornado Warning that holds the column's place now. */
export interface Warning {
  /** The warning's own tag: "OBSERVED", "RADAR INDICATED", "POSSIBLE". */
  tag: string | null;
  /** Its "SOURCE..." line. */
  source?: string | null;
}

export interface Facts {
  /** Minutes since the beam passed the column; null: there has been no scan with it. */
  ageMin: number | null;
  /** Rotation found in the newest lowest scan. */
  found: boolean;
  /** The newest scan of the radar, minutes ago; null: no data. */
  scanMin: number | null;
  /** The debris sign in the newest lowest scan. */
  debris: boolean;
  /** The Tornado Warning at the column's place, if there is one. Undefined: the warnings couldn't be read. */
  warning: Warning | null | undefined;
}

export const OLD_MIN = 6;
export const GONE_MIN = 15;

/** Of the Tornado Warnings that hold a place now, the one to go by: one that says the tornado is there, else the newest (they come newest first). */
export function leadingWarning<W extends Warning>(holding: readonly W[]): W | null {
  return holding.find((w) => confirmed(w)) ?? holding[0] ?? null;
}

function confirmed(w: Warning): boolean {
  const says = `${w.tag ?? ""} | ${w.source ?? ""}`.toUpperCase();
  return (/\bOBSERVED\b/.test(w.tag?.toUpperCase() ?? "") || /RADAR[ -]CONFIRMED|CONFIRMED TORNADO/.test(says)) && !/\b(NOT|NO|UNCONFIRMED)\b/.test(says);
}

/** Why the word "tornado" may be used for what's drawn; null: it may not. */
export function tornadoBy({ warning, debris, found, scanMin }: Facts): "warning" | "debris" | null {
  if (warning && confirmed(warning)) return "warning";
  return debris && found && scanMin !== null && scanMin <= OLD_MIN ? "debris" : null;
}

const minutes = (m: number) => (m < 0.75 ? "less than a minute" : m < 1.5 ? "1 minute" : `${Math.round(m)} minutes`);

export type State = "measured" | "worked out" | "old" | "gone" | "not found" | "no data";

/** How the column stands: nothing is drawn as the present in "gone", "not found" and "no data". */
export function stateOf(f: Facts): State {
  if (f.scanMin === null || f.scanMin > GONE_MIN) return "no data";
  if (f.ageMin === null) return "not found";
  if (f.ageMin > GONE_MIN) return "gone";
  if (f.ageMin > OLD_MIN) return "old";
  return f.found && f.ageMin < 0.75 ? "measured" : "worked out";
}

export interface Said {
  title: string;
  /** What is known and how old it is. */
  lines: string[];
  /** The first line of all, when a warning stands here. */
  shelter: string | null;
}

export const SHELTER = "Tornado Warning here: take shelter now, whatever this picture shows.";
export const SHELTER_INSIDE = "Tornado Warning on this map. Anyone inside its red line: take shelter now, whatever this picture shows.";
export const NO_WARNING = "No Tornado Warning on this map at this minute. That doesn't make it safe.";

/** The line above everything: whether the rotation's place is warned, and how many Tornado Warnings the map shows anywhere. Undefined: they couldn't be read. */
export function shelterLine(here: boolean, onMap: number | undefined): { text: string; warned: boolean } {
  if (onMap === undefined) return { text: "The official warnings couldn't be read. Check weather.gov.", warned: false };
  return here ? { text: SHELTER, warned: true } : onMap ? { text: SHELTER_INSIDE, warned: true } : { text: NO_WARNING, warned: false };
}
export const NOT_SAFE = "Outside the area isn't a safe place. It misses about one in ten, and other storms can form.";
export const MOSTLY = "Most rotating storms never make a tornado, and some tornadoes come without strong rotation on radar.";
const NOT_NOTHING = "That doesn't mean nothing is there.";

export function say(f: Facts): Said {
  const state = stateOf(f), by = tornadoBy(f), lines: string[] = [];
  const drawn = state === "measured" || state === "worked out" || state === "old";
  const title = by === "warning" ? "Tornado, says the National Weather Service" : by === "debris" && drawn ? "Rotation with a debris sign" : drawn ? "Rotation in the storm" : state === "no data" ? "No radar data" : "No rotation found";
  if (by === "warning") lines.push(/OBSERVED/.test(f.warning?.tag?.toUpperCase() ?? "") && !/RADAR[ -]CONFIRMED/i.test(f.warning?.source ?? "") ? "The Tornado Warning here says a tornado was observed." : "The Tornado Warning here says radar confirmed a tornado.");
  if (by === "debris" || (by === "warning" && f.debris && f.found)) lines.push("The radar sees likely debris at the rotation: a tornado has probably done damage. It may not be on the ground now.");
  if (state === "no data") lines.push(f.scanMin === null ? "There is no radar scan to look at." : `The newest radar scan is ${minutes(f.scanMin)} old. That's too old for a picture of now.`, NOT_NOTHING);
  else if (state === "not found") lines.push(`The newest scan, ${minutes(f.scanMin!)} old, shows no rotation the program could follow.`, NOT_NOTHING);
  else if (state === "gone") lines.push(`The rotation was last seen ${minutes(f.ageMin!)} ago. The scans since then don't show it.`, NOT_NOTHING);
  else {
    const old = state === "old" ? "Old: the" : "The";
    lines.push(state === "measured" ? "The beam passed it less than a minute ago." : `${old} beam last passed it ${minutes(f.ageMin!)} ago. Its place now is worked out, not measured.`);
    if (!f.found) lines.push("The newest scan didn't find it again.");
    if (!by) lines.push("The radar sees rotation, not a tornado.");
  }
  if (f.warning === undefined) lines.push("The official warnings couldn't be read. Check weather.gov.");
  return { title, lines, shelter: f.warning ? SHELTER : null };
}

const nice = (x: number, step: number) => (Math.round(x / step) * step).toLocaleString("en-US");

/** How wide and how high the radar looks at a distance, in plain words. */
export function beamWords(km: number, deg = 0.5): string {
  const b = beamAt(km, deg), miles = Math.round(km / KM_PER_MILE), wide = b.widthKm / KM_PER_MILE;
  const low = b.bottomKm * FT_PER_KM;
  return `${miles} miles from the radar the beam is ${wide < 0.95 ? `${nice(wide, 0.1).replace(/^0?\./, "0.")} miles` : wide < 1.05 ? "1 mile" : `${wide.toFixed(1)} miles`} wide. ${low < 300 ? "It reaches down close to the ground" : `Nothing below about ${nice(low, low < 1000 ? 100 : 500)} feet is seen`}.`;
}
