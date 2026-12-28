import { slowConnection } from "./connection";

/** Below this many KB a second the radar's newest picture takes seconds, and nothing may come in beside it. */
const WEAK_KBS = 100;

/** The page itself comes this much smaller than it is. From the service worker its size over the line isn't told. */
const PACKED = 3.6;

/**
 * Whether the line is weak by how fast the last answers came in, not only by what the browser says: Chrome calls a line
 * of 50 KB/s "4g" while its answers begin quickly, and Safari says nothing. What came out of a cache doesn't count, and
 * without enough to go by it isn't weak. The first to go by is the page itself: the weather service's servers don't let
 * a page see how large their answers were.
 */
export function weakLine(): boolean {
  if (slowConnection()) return true;
  const since = performance.now() - 30_000;
  let [bytes, ms, end] = [0, 0, 0];
  const all = ["navigation", "resource"].flatMap((type) => performance.getEntriesByType(type)) as PerformanceResourceTiming[];
  for (const e of all) {
    const size = e.transferSize || (e.entryType === "navigation" ? e.decodedBodySize / PACKED : 0);
    if (!size || e.responseEnd < since) continue;
    bytes += size;
    // Several at once share the line: their time counts once.
    ms += Math.max(0, e.responseEnd - Math.max(end, e.responseStart));
    end = Math.max(end, e.responseEnd);
  }
  return bytes > 3_000 && bytes / ms < WEAK_KBS;
}
