/** Stepping through the scenes and the scans of the loop, and what the zoom of a scene means in a smaller preview. Pure. */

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
