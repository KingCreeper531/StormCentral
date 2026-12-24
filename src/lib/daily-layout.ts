/**
 * The Daily page's customisable layout: which panels show, in what order, and
 * where on wide screens (the wide left column, the narrow right one, or full
 * width). Phones show the visible panels in order, one column.
 */

export const DAILY_PANELS = [
  { id: "storms", label: "Storms heading your way", col: "full", hint: "Shows when radar sees a strong storm coming" },
  { id: "hero", label: "Current conditions", col: "main" },
  { id: "nowcast", label: "Next 3 hours", col: "side" },
  { id: "hourly", label: "Hourly forecast", col: "main" },
  { id: "radar", label: "Radar", col: "side" },
  { id: "severe", label: "Severe weather outlook", col: "full", hint: "Shows when you're in an SPC risk area" },
  { id: "conditions", label: "Conditions", col: "main" },
  { id: "outlook", label: "10-day forecast", col: "side" },
  { id: "sunmoon", label: "Sun and moon", col: "main" },
  { id: "notes", label: "Forecaster notes", col: "main", hint: "US only" },
  { id: "climate", label: "Compared with normal", col: "side", hint: "US only" },
  { id: "rainfall", label: "Rainfall and flooding", col: "main" },
  { id: "fire", label: "Fire and smoke", col: "side" },
  { id: "reports", label: "Reports near you", col: "full" },
] as const satisfies readonly { id: string; label: string; col: DailyColumn; hint?: string }[];

export type DailyPanelId = (typeof DAILY_PANELS)[number]["id"];
export type DailyColumn = "main" | "side" | "full";

export interface DailyItem {
  id: DailyPanelId;
  col: DailyColumn;
  hidden: boolean;
}

const IDS = new Set<string>(DAILY_PANELS.map((p) => p.id));
const COLS = new Set<string>(["main", "side", "full"]);

export const panelInfo = (id: DailyPanelId) => DAILY_PANELS.find((p) => p.id === id)!;

export const defaultDailyLayout = (): DailyItem[] => DAILY_PANELS.map((p) => ({ id: p.id, col: p.col, hidden: false }));

/**
 * A saved layout made safe: unknown or repeated panels dropped, bad columns
 * reset, and panels added in later versions appended (visible) where they
 * sit in the default order.
 */
export function normalizeDailyLayout(saved: unknown): DailyItem[] {
  if (!Array.isArray(saved)) return defaultDailyLayout();
  const out: DailyItem[] = [];
  const seen = new Set<string>();
  for (const raw of saved) {
    const r = raw as Partial<DailyItem> | null;
    if (!r || typeof r.id !== "string" || !IDS.has(r.id) || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, col: typeof r.col === "string" && COLS.has(r.col) ? r.col : panelInfo(r.id).col, hidden: r.hidden === true });
  }
  DAILY_PANELS.forEach((p, i) => {
    if (seen.has(p.id)) return;
    // After the nearest default-order predecessor that is present.
    const before = DAILY_PANELS.slice(0, i).map((q) => q.id).reverse().find((id) => seen.has(id));
    const at = before ? out.findIndex((x) => x.id === before) + 1 : 0;
    out.splice(at, 0, { id: p.id, col: p.col, hidden: false });
    seen.add(p.id);
  });
  return out;
}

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

/** Wide screens: runs of main/side panels become two-column sections; full-width panels sit between them. */
export function dailySections(items: DailyItem[]): ({ kind: "full"; item: DailyItem } | { kind: "split"; main: DailyItem[]; side: DailyItem[] })[] {
  const out: ({ kind: "full"; item: DailyItem } | { kind: "split"; main: DailyItem[]; side: DailyItem[] })[] = [];
  for (const item of items) {
    if (item.col === "full") {
      out.push({ kind: "full", item });
      continue;
    }
    let last = out[out.length - 1];
    if (!last || last.kind !== "split") {
      last = { kind: "split", main: [], side: [] };
      out.push(last);
    }
    last[item.col].push(item);
  }
  return out;
}

/* ---------- How a layout is drawn ---------- */

/** What the opening and the band under it are made of, in the default order. */
const TOP: ReadonlySet<DailyPanelId> = new Set(["storms", "hero", "nowcast", "hourly", "radar"]);
/** Of those, what has its place in the opening itself, beside the warning or on the sky. */
const OPENING: ReadonlySet<DailyPanelId> = new Set(["storms", "hero", "radar"]);

/** These lead the page as its opening whichever comes first and whatever column they have: a warning or a storm, then the temperature. */
const LEAD: ReadonlySet<DailyPanelId> = new Set(["storms", "hero"]);

export interface DailyPage {
  /**
   * Panels drawn at the top of the page as one piece: the opening (storm
   * tracking, the temperature, the map) and the band (rain, hours, ten days).
   * What isn't in it is missing there on purpose: the piece closes up.
   */
  top: ReadonlySet<DailyPanelId>;
  /** The panels below, in the page's own design: any of them hidden just leaves its place out. Null when their order or columns were changed. */
  designed: ReadonlySet<DailyPanelId> | null;
  /** The panels below as the person arranged them; empty when `designed` is set. */
  saved: DailyItem[];
}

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

/** Whether left, right or full width changes anything for this panel where it stands: at the head of the page it's always full width. */
export function columnMatters(visible: readonly DailyItem[], id: DailyPanelId): boolean {
  const drawn = (col: DailyColumn) => {
    const page = dailyPage(visible.map((x) => (x.id === id ? { ...x, col } : x)));
    return JSON.stringify([[...page.top].sort(), page.designed && [...page.designed].sort(), page.saved]);
  };
  return new Set((["main", "side", "full"] as const).map(drawn)).size > 1;
}
