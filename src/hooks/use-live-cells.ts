import { useMemo } from "react";
import { nearCanada } from "@/lib/abroad";
import { CELL_OLD_MS } from "@/lib/feeds/cell-track";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { trueTime } from "@/lib/feeds/true-time";
import { tellsNone } from "@/lib/none-told";
import { ownTracks } from "@/lib/own-tracks";
import { lostStorm } from "@/lib/silent-radar";
import { incomingStorms, onlyWeak, overCells, overhead, passingStorms, turningStorms, withOthers, type IncomingStorm } from "@/lib/storm-eta";
import { lowLiquid, mayBeNone } from "@/lib/storm-word";
import { useAppStore } from "@/store/app-store";
import { useStormCells } from "./queries";
import { useNow } from "./use-now";

const NONE: StormCell[] = [];

/** Those that are told, and which of them may be winter rain, by the same sums as the server's (api/storm-eta). */
function arriving(...of: Parameters<typeof ownTracks.of & {}>): IncomingStorm[] {
  const first = new Set(incomingStorms(...of).map((s) => s.id));
  const every = incomingStorms(...of, Infinity).map((s) => ({ ...s, ...(lowLiquid(of[0].filter((c) => c.id === s.id || s.also?.includes(c.id))) === "least" && { echo: true as const }) }));
  return withOthers(every, (s) => first.has(s.id), (s) => !!s.echo);
}

// The storm tracking then has them too, and needs no answer from the server (hooks/use-opening). Only the server can say
// that one is no storm; these numbers, which may be newer, have to agree: here
// `echo` and `overRain` say that they do.
ownTracks.of = (cells, p, now, warned) => ({ storms: arriving(cells, p, now, warned), ...(onlyWeak(cells, p, now, incomingStorms(cells, p, now, warned, Infinity)) && { weak: true }), ...(overCells(cells, p, now).every(mayBeNone) && { overRain: true }), passing: passingStorms(cells, p, now, warned), turning: turningStorms(cells, p, now, warned), ...overhead(cells, p, now), lost: lostStorm(cells, p, now) });

ownTracks.nearCanada = nearCanada;

/** Those seen lately enough; the same list while that's all of them. */
const drawable = (cells: StormCell[], now: number) => {
  const gone = (c: StormCell) => now - Date.parse(c.time) > CELL_OLD_MS;
  return cells.some(gone) ? cells.filter((c) => !gone(c)) : cells;
};

/**
 * The radars' storm cells as they are now, for a map that shows them: none while it doesn't, and none beside an old
 * storm. A request that's switched off still hands back what it loaded before, so today's storms would stay on a map
 * of another day. Nor any from an old list: after a phone has slept, those of two hours ago stood there as if they were
 * now, until the new list came. By the age at which a storm's own card says that nobody knows where it is; `known` has
 * them all the same (also a single one that a radar whose feed has stopped saw last), for a card that is open, and `old` is when that list was made, for the map to say why none is on it.
 */
export function useLiveCells(shown: boolean) {
  const live = useAppStore((s) => s.archiveAt == null);
  const now = useNow();
  const query = useStormCells(shown && live);
  const recent = tellsNone({ ...query, isPlaceholderData: false }, now, CELL_OLD_MS);
  const known = shown && live ? (query.data?.cells ?? NONE) : NONE;
  const old = shown && live && query.data && !recent ? Date.parse(query.data.updated) || trueTime(query.dataUpdatedAt) : null;
  const cells = useMemo(() => (recent ? drawable(known, now) : NONE), [recent, known, now]);
  return { query, cells, known, old };
}
