import { CELL_OLD_MS } from "@/lib/feeds/cell-track";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { trueTime } from "@/lib/feeds/true-time";
import { tellsNone } from "@/lib/none";
import { ownTracks } from "@/lib/own-tracks";
import { incomingStorms, PASS_KM, passingStorms, stormOver, turningStorms } from "@/lib/storm-eta";
import { useAppStore } from "@/store/app-store";
import { useStormCells } from "./queries";
import { useNow } from "./use-now";

const NONE: StormCell[] = [];

// The storm tracking then has them too, and needs no answer from the server (hooks/use-opening).
ownTracks.of = (cells, p, now, warned) => ({ storms: incomingStorms(cells, p, now, warned), passing: passingStorms(cells, p, now, warned), turning: turningStorms(cells, p, now, warned), over: stormOver(cells, p, now), near: !!stormOver(cells, p, now, PASS_KM) });

/**
 * The radars' storm cells as they are now, for a map that shows them: none while it doesn't, and none beside an old
 * storm. A request that's switched off still hands back what it loaded before, so today's storms would stay on a map
 * of another day. Nor any from an old list: after a phone has slept, those of two hours ago stood there as if they were
 * now, until the new list came. By the age at which a storm's own card says that nobody knows where it is; `known` has
 * them all the same, for a card that is open, and `old` is when that list was made, for the map to say why none is on it.
 */
export function useLiveCells(shown: boolean) {
  const live = useAppStore((s) => s.archiveAt == null);
  const query = useStormCells(shown && live);
  const recent = tellsNone({ ...query, isPlaceholderData: false }, useNow(), CELL_OLD_MS);
  const known = shown && live ? (query.data?.cells ?? NONE) : NONE;
  const old = shown && live && query.data && !recent ? Date.parse(query.data.updated) || trueTime(query.dataUpdatedAt) : null;
  return { query, cells: recent ? known : NONE, known, old };
}
