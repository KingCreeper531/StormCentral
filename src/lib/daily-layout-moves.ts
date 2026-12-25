/** What only the editor of the Daily page needs of its layout. Apart from ./daily-layout, which every page starts with. */
import { dailyPage, type DailyColumn, type DailyItem, type DailyPanelId } from "./daily-layout";

/**
 * The visible panel a move would swap with. On wide screens (`columns`) a
 * panel moves within its own column, or past a full-width panel into the
 * next section; full-width panels step past any panel.
 */
function neighbor(layout: DailyItem[], id: DailyPanelId, dir: -1 | 1, columns: boolean): DailyItem | null {
  const visible = layout.filter((x) => !x.hidden);
  const i = visible.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const me = visible[i]!;
  for (let j = i + dir; j >= 0 && j < visible.length; j += dir) {
    const x = visible[j]!;
    if (!columns || me.col === "full" || x.col === "full" || x.col === me.col) return x;
  }
  return null;
}

export const canMoveDailyItem = (layout: DailyItem[], id: DailyPanelId, dir: -1 | 1, columns = false) => neighbor(layout, id, dir, columns) != null;

/** Moves a panel one step (hidden panels keep their place). */
export function moveDailyItem(layout: DailyItem[], id: DailyPanelId, dir: -1 | 1, columns = false): DailyItem[] {
  const target = neighbor(layout, id, dir, columns);
  if (!target) return layout;
  const next = [...layout];
  const a = next.findIndex((x) => x.id === id);
  const b = next.findIndex((x) => x.id === target.id);
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

/** Whether left, right or full width changes anything for this panel where it stands: at the head of the page it's always full width. */
export function columnMatters(visible: readonly DailyItem[], id: DailyPanelId): boolean {
  const drawn = (col: DailyColumn) => {
    const page = dailyPage(visible.map((x) => (x.id === id ? { ...x, col } : x)));
    return JSON.stringify([[...page.top].sort(), page.designed && [...page.designed].sort(), page.saved]);
  };
  return new Set((["main", "side", "full"] as const).map(drawn)).size > 1;
}
