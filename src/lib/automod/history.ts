/**
 * What the auto mod makes of a post next to what the same person posted in the last hour: the same thing over and
 * over, or far more than one person can see. Pure; the server looks up the past (server/automod.ts).
 */
import { haversineKm, type LatLon } from "../geo";
import { HAZARDS, type ModReason } from "./reasons";
import { fingerprint } from "./text";

const MIN = 60_000;
/** How far back the past is read. */
export const LOOK_BACK_MS = 60 * MIN;
/** A report sent again within this, the same in every way, is a second tap on Post. */
const DOUBLE_MS = 2 * MIN;
/** Texts shorter than this ("Hail", "Stay safe!") are said often without meaning harm. */
const SHORT = 20;
/** A report of a hazard is only the same report again when it is about the same place: storms move, and so do chasers. */
const SAME_PLACE_KM = 2;

export interface PastPost extends Partial<LatLon> {
  text: string;
  at: number;
  category?: string;
}

export interface HistoryHit {
  /** "flag": posted all the same, and the moderators look at it. */
  action: "flag" | "hold" | "refuse";
  reason: ModReason;
  found: string;
}

/**
 * `past` is the same person's last hour of the same kind (reports or comments). A report is only ever refused as a
 * second tap on Post: a chaser may well have ten things to report in an hour, and a person looks at the rest.
 */
export function judgeHistory(post: PastPost, past: readonly PastPost[], newAccount: boolean): HistoryHit | null {
  const print = fingerprint(post.text);
  const recent = past.filter((p) => post.at - p.at < LOOK_BACK_MS && p.at <= post.at);
  const same = recent.filter((p) => fingerprint(p.text) === print);
  const isReport = post.category !== undefined;
  const found = post.text.slice(0, 120);

  if (isReport && same.some((p) => post.at - p.at < DOUBLE_MS && p.category === post.category && p.lat === post.lat && p.lon === post.lon)) {
    return { action: "refuse", reason: "repeat", found };
  }
  const here = { lat: post.lat ?? 0, lon: post.lon ?? 0 };
  const again = HAZARDS.has(post.category ?? "") ? same.filter((p) => haversineKm(here, { lat: p.lat ?? 0, lon: p.lon ?? 0 }) <= SAME_PLACE_KM) : same;
  if (print && again.length >= (print.length < SHORT ? 5 : 2)) return { action: !isReport ? "refuse" : post.category === "tornado" ? "flag" : "hold", reason: "repeat", found };
  if (!isReport) {
    const minute = recent.filter((p) => post.at - p.at < MIN).length;
    return minute >= 6 ? { action: "refuse", reason: "flood", found: `${minute + 1} in a minute` } : null;
  }
  if (!newAccount) return null;
  const burst = recent.filter((p) => post.at - p.at < 10 * MIN).length;
  if (burst >= 5) return { action: "hold", reason: "flood", found: `${burst + 1} in 10 minutes` };
  const places: LatLon[] = [here];
  for (const p of recent) {
    const q = { lat: p.lat ?? 0, lon: p.lon ?? 0 };
    if (places.every((x) => haversineKm(x, q) > 300)) places.push(q);
  }
  return places.length >= 3 ? { action: "hold", reason: "flood", found: `${places.length} places far apart in an hour` } : null;
}
