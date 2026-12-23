/** Stepping through the scenes and the scans of the loop, and what the zoom of a scene means in a smaller preview. Pure. */
import type { LatLon } from "../geo";
import type { PathPlace } from "../storm-path";

/** The scene after (or before) the one on air, round and round; the first one when none is. */
export function nextScene(ids: readonly string[], current: string | null, by: 1 | -1): string | null {
  if (!ids.length) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at < 0) return by > 0 ? ids[0]! : ids[ids.length - 1]!;
  return ids[(at + by + ids.length) % ids.length]!;
}

/** The frame closest to this moment; -1 without frames. */
export function nearestFrame(frames: readonly { time: number }[], at: number): number {
  let best = -1;
  for (let i = 0; i < frames.length; i++) if (best < 0 || Math.abs(frames[i]!.time - at) < Math.abs(frames[best]!.time - at)) best = i;
  return best;
}

/**
 * How much further out a smaller preview's map has to be to show as much as
 * the picture: `k` and `airK` are window pixels to one of the picture's.
 */
export const zoomBy = (k: number, airK: number): number => (k > 0 && airK > 0 ? Math.log2(k / airK) : 0);

/** A scene's name from the place it shows: "North Platte", not "North Platte, NE". */
export const shortName = (name: string) => name.split(",")[0]!.trim();

/**
 * The town a saved view is named after: near its middle, a city before a town
 * before a village. Null where there's none ("Scene 3" then).
 */
export function sceneTown(towns: readonly PathPlace[], center: LatLon, heightDeg: number): string | null {
  const away = (p: LatLon) => Math.hypot(p.lat - center.lat, (p.lon - center.lon) * Math.cos((center.lat * Math.PI) / 180)) / heightDeg;
  let best: { name: string; score: number } | null = null;
  for (const p of towns) {
    const d = away(p);
    // Under the box along the bottom, or outside.
    if (!(d < 0.35)) continue;
    const score = d + p.size * 0.14;
    if (!best || score < best.score) best = { name: p.name, score };
  }
  return best?.name ?? null;
}
