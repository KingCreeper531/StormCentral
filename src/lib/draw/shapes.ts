/**
 * Drawing on the map (a telestrator): freehand pen strokes, lines, arrows,
 * circles and text labels, pinned to map coordinates so they stay on the
 * storm when the map moves. Everything here is pure and checked: anything
 * from outside goes through `cleanShapes` first.
 */

export type DrawKind = "pen" | "line" | "arrow" | "circle" | "text";
export const DRAW_KINDS: readonly DrawKind[] = ["pen", "line", "arrow", "circle", "text"];

/** Bright enough on radar and the dark map: red, yellow, white, teal, violet. */
export const DRAW_COLORS = ["#ff3b3b", "#ffd60a", "#ffffff", "#2dd4bf", "#c084fc"] as const;
export const DRAW_WIDTHS = [3, 6] as const;

export type LonLat = [number, number];

export interface Shape {
  id: string;
  kind: DrawKind;
  color: string;
  width: number;
  /** pen: the stroke; line, arrow: start and end; circle: centre and a point on the edge; text: where it sits. */
  points: LonLat[];
  text?: string;
}

export const LIMITS = { shapes: 200, points: 800, text: 60 } as const;

const isLonLat = (p: unknown): p is LonLat => Array.isArray(p) && p.length === 2 && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const COLORS = new Set<string>(DRAW_COLORS);

/** Shapes from storage or another window made safe: known kinds and colours, bounded sizes, plain text. Invalid ones are dropped. */
export function cleanShapes(input: unknown): Shape[] {
  if (!Array.isArray(input)) return [];
  const out: Shape[] = [];
  for (const raw of input.slice(0, LIMITS.shapes)) {
    const s = raw as Partial<Shape>;
    if (!s || typeof s !== "object" || !DRAW_KINDS.includes(s.kind as DrawKind) || !Array.isArray(s.points)) continue;
    const points = s.points.filter(isLonLat).slice(0, LIMITS.points).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5] as LonLat);
    const need = s.kind === "text" ? 1 : 2;
    if (points.length < need) continue;
    const text = s.kind === "text" ? String(s.text ?? "").replace(/\p{Cc}/gu, " ").trim().slice(0, LIMITS.text) : undefined;
    if (s.kind === "text" && !text) continue;
    out.push({
      id: typeof s.id === "string" && /^[\w-]{1,40}$/.test(s.id) ? s.id : Math.random().toString(36).slice(2, 10),
      kind: s.kind as DrawKind,
      color: COLORS.has(s.color as string) ? (s.color as string) : DRAW_COLORS[0],
      width: (DRAW_WIDTHS as readonly number[]).includes(s.width as number) ? (s.width as number) : DRAW_WIDTHS[0],
      points: s.kind === "text" ? points.slice(0, 1) : s.kind === "pen" ? points : points.slice(0, 2),
      ...(text ? { text } : {}),
    });
  }
  return out;
}
