/**
 * The scan times of the last loop from NOAA, for a page that's opened again without a connection. The pictures are
 * still in the browser's own cache then: NOAA lets it keep each one for 2½ hours. Without their times nothing would ask
 * for them. One loop only, of one radar or area: about 2 kB.
 */
const KEY = "stormcentral:last-loop";
/** As long as the browser may keep a picture. */
export const KEPT_MS = 2.5 * 3_600_000;

interface Kept {
  layer: string;
  times: string[];
}

function read(layer: string, now: number): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Kept> | null;
    if (kept?.layer !== layer || !Array.isArray(kept.times)) return [];
    return kept.times.filter((t) => typeof t === "string" && now - Date.parse(t) < KEPT_MS);
  } catch {
    return []; // Unreadable, or no storage.
  }
}

/** Notes a layer's list of times. A shorter loop's list (Daily's) doesn't take the older scans of a longer one away. */
export function keepLoop(layer: string, times: readonly string[], now = Date.now()) {
  const all = [...new Set([...read(layer, now), ...times])].sort();
  try {
    localStorage.setItem(KEY, JSON.stringify({ layer, times: all } satisfies Kept));
  } catch {
    /* no room, or no storage: nothing to fall back on */
  }
}

/** The times kept for this layer, oldest first; undefined when there are none, or they're too old for the pictures to be there. */
export function keptLoop(layer: string, now = Date.now()): string[] | undefined {
  const times = read(layer, now);
  if (times.length) return times;
  try {
    const { times: old } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Kept>;
    if (Array.isArray(old) && !old.some((t) => now - Date.parse(t) < KEPT_MS)) localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
  return undefined;
}
