/** The panels of Daily's page in their order. */
import { DAILY_PANELS, type DailyPanelId, type DailyItem, type DailyPage } from "./daily-layout";

/* ---------- How a layout is drawn ---------- */

/** What the opening and the band under it are made of, in the default order. */
const TOP: ReadonlySet<DailyPanelId> = new Set(["storms", "hero", "nowcast", "hourly", "radar"]);
/** Of those, what has its place in the opening itself, beside the warning or on the sky. */
const OPENING: ReadonlySet<DailyPanelId> = new Set(["storms", "hero", "radar"]);

/** These lead the page as its opening whichever comes first and whatever column they have: a warning or a storm, then the temperature. */
const LEAD: ReadonlySet<DailyPanelId> = new Set(["storms", "hero"]);

/** Whether these panels still stand where the default layout has them, apart from hidden ones. */
const untouched = (items: readonly DailyItem[]): boolean => {
  let last = -1;
  return items.every((x) => {
    const at = DAILY_PANELS.findIndex((p) => p.id === x.id);
    const ok = at > last && DAILY_PANELS[at]!.col === x.col;
    last = at;
    return ok;
  });
};

/**
 * How to draw the visible panels. The page is designed as a whole, so the
 * default layout, also with panels hidden, is drawn as designed: opening,
 * band, sections. Once panels are moved or given another column, the opening
 * still leads, with what the person left at the top of their page; everything
 * after it keeps their order and their left, right and full width. Moving
 * something further down leaves the top of the page as it was.
 *
 * Nothing about warnings is decided here: the opening shows those whatever the layout.
 */
export function dailyPage(visible: readonly DailyItem[]): DailyPage {
  const lead = visible.filter((x) => TOP.has(x.id));
  const rest = visible.filter((x) => !TOP.has(x.id));
  const ids = (items: readonly DailyItem[]) => new Set(items.map((x) => x.id));
  const first = visible.findIndex((x) => !LEAD.has(x.id));
  const leading = first < 0 ? visible.length : first;
  if (visible.slice(0, lead.length).every((x) => TOP.has(x.id)) && untouched(lead.slice(leading))) {
    if (!untouched(rest)) return { top: ids(lead), designed: null, saved: rest };
    // The ten days are the last row of the band.
    const days = rest.filter((x) => x.id === "outlook");
    return { top: ids([...lead, ...days]), designed: ids(rest.filter((x) => x.id !== "outlook")), saved: [] };
  }
  const n = visible.findIndex((x) => !OPENING.has(x.id));
  const cut = n < 0 ? visible.length : n;
  return { top: ids(visible.slice(0, cut)), designed: null, saved: visible.slice(cut) };
}
