/** So long between two pictures of the page is a map that hangs. */
const HANGS_MS = 100;
/** Decided after so long, from this many of them at least. */
const LOOK_MS = 4_000;
const LOOK_AT = 8;
/** A map that has done well for so long needs no more watching: moving it is what the frame budget looks at. */
const WATCH_MS = 60_000;
/** Away in another tab, or a computer that slept. */
const PAUSE_MS = 3_000;

/** Whether most of the time went into pictures that took too long. */
export function hangs(gaps: readonly number[]): boolean {
  const all = gaps.reduce((sum, ms) => sum + ms, 0);
  return gaps.length >= LOOK_AT && gaps.reduce((sum, ms) => sum + (ms > HANGS_MS ? ms : 0), 0) > all * 0.6;
}

/** Looks at the times between the page's pictures, and tells once if they are too long. Gives back how to stop. */
export function watchPictures(slow: () => void): () => void {
  let last: number | null = null;
  let begun: number | null = null;
  let gaps: number[] = [];
  let id = requestAnimationFrame(function look(t) {
    begun ??= t;
    if (last !== null && t - last < PAUSE_MS) gaps.push(t - last);
    last = t;
    if (gaps.length >= LOOK_AT && gaps.reduce((sum, ms) => sum + ms, 0) > LOOK_MS) {
      if (hangs(gaps)) return slow();
      gaps = [];
    }
    if (t - begun < WATCH_MS) id = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(id);
}
