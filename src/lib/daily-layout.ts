/**
 * The Daily page's customisable layout: which panels show, in what order, and
 * where on wide screens (the wide left column, the narrow right one, or full
 * width). Phones show the visible panels in order, one column.
 */

/** What they are called is in ./daily-panel-names: only the page's editor and a panel that failed say it, and this comes with every page. */
export const DAILY_PANELS = [
  { id: "storms", col: "full" },
  { id: "hero", col: "main" },
  { id: "nowcast", col: "side" },
  { id: "hourly", col: "main" },
  { id: "radar", col: "side" },
  { id: "severe", col: "full" },
  { id: "conditions", col: "main" },
  { id: "outlook", col: "side" },
  { id: "sunmoon", col: "main" },
  { id: "notes", col: "main" },
  { id: "climate", col: "side" },
  { id: "rainfall", col: "main" },
  { id: "fire", col: "side" },
  { id: "reports", col: "full" },
] as const satisfies readonly { id: string; col: DailyColumn }[];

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
