import type { StormCell } from "@/lib/feeds/storm-cells";
import { useAppStore } from "@/store/app-store";
import { useStormCells } from "./queries";

const NONE: StormCell[] = [];

/**
 * The radars' storm cells as they are now, for a map that shows them: none while it doesn't, and none beside an old
 * storm. A request that's switched off still hands back what it loaded before, so today's storms would stay on a map
 * of another day.
 */
export function useLiveCells(shown: boolean) {
  const live = useAppStore((s) => s.archiveAt == null);
  const query = useStormCells(shown && live);
  return { query, cells: shown && live ? (query.data?.cells ?? NONE) : NONE };
}
