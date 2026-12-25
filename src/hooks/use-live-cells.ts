import { CELL_OLD_MS } from "@/lib/feeds/cell-track";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { tellsNone } from "@/lib/none";
import { useAppStore } from "@/store/app-store";
import { useStormCells } from "./queries";
import { useNow } from "./use-now";

const NONE: StormCell[] = [];

/**
 * The radars' storm cells as they are now, for a map that shows them: none while it doesn't, and none beside an old
 * storm. A request that's switched off still hands back what it loaded before, so today's storms would stay on a map
 * of another day. Nor any from an old list: after a phone has slept, those of two hours ago stood there as if they were
 * now, until the new list came. By the age at which a storm's own card says that nobody knows where it is; `known` has
 * them all the same, for a card that is open.
 */
export function useLiveCells(shown: boolean) {
  const live = useAppStore((s) => s.archiveAt == null);
  const query = useStormCells(shown && live);
  const recent = tellsNone({ ...query, isPlaceholderData: false }, useNow(), CELL_OLD_MS);
  const known = shown && live ? (query.data?.cells ?? NONE) : NONE;
  return { query, cells: recent ? known : NONE, known };
}
