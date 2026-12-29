import type { LatLon } from "../geo";
import type { StormCell, StormCellsResponse } from "./storm-cells";
import { askedLook, sameStorm } from "./tvs-look.browser";

/**
 * Which rotations have a small triangle (lib/tvs-rule), put into the storm list where it's made. Our own server asks the
 * rule, once for everybody. The Windows app's (ON_DEMAND) asks ours, as the Android app does (./tvs-look.browser). The
 * copy on Vercel starts anew all the time and remembers nothing, so there every triangle is as large as ever.
 *
 * Our server's list never waits for that: it goes out as it is, and says it from the next answer on. A storm that the
 * last list called small keeps that until then, or its triangle would go large and small again with every new list; one
 * that's new is large.
 */
interface Word {
  /** By id, where each was: a radar gives the same id to another storm later. */
  small: ReadonlyMap<string, LatLon>;
  at: number;
}
let last: Word | null = null;
/** A word this old says nothing any more, about whichever list: the next one should have been here twice. */
const WORD_MS = 3 * 60_000;

const asksApp = () => typeof window !== "undefined" || !!process.env.ON_DEMAND;

/** Where a new list is made. */
export async function withLook(cells: StormCell[]): Promise<StormCell[]> {
  if (asksApp()) return askedLook(cells);
  // (Written out here, so that the Android build leaves the server's code away: it makes the pages with this file too.)
  if (process.env.NEXT_PUBLIC_BUILD_TARGET !== "mobile" && !process.env.VERCEL)
    void import("../server/tvs-judge")
      .then(({ judge }) => judge(cells))
      .then((small) => void (last = { small: new Map(cells.flatMap((c) => (small.has(c.id) ? [[c.id, c]] : []))), at: Date.now() }))
      .catch((err: unknown) => {
        last = null;
        console.error("[tvs]", err instanceof Error ? err.message : err);
      });
  return cells;
}

/** The same object for the same list and word: an answer is written and compressed once (server/respond). */
const said = new WeakMap<StormCellsResponse, { word: Word; list: StormCellsResponse }>();
/** The list as it's given out. */
export function looked(list: StormCellsResponse): StormCellsResponse {
  const word = last;
  if (!word?.small.size || Math.abs(Date.now() - word.at) > WORD_MS) return list;
  const before = said.get(list);
  if (before?.word === word) return before.list;
  const isSmall = (c: StormCell) => {
    const was = c.tvs === "TVS" && word.small.get(c.id);
    return !!was && sameStorm(was, c);
  };
  const now = { ...list, cells: list.cells.map((c) => (isSmall(c) ? { ...c, small: true as const } : c)) };
  said.set(list, { word, list: now });
  return now;
}
