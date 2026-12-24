import type { DrawKind } from "@/lib/draw/shapes";
import type { LatLon } from "@/lib/geo";

/** What Enter and Backspace do to the points set with the keyboard on the radar map (map/measure-keys, draw/draw-keys). */

/** The same spot: the map hasn't moved in between. */
export const samePoint = (p: LatLon, q: LatLon) => Math.abs(p.lat - q.lat) < 1e-6 && Math.abs(p.lon - q.lon) < 1e-6;

/** The two ends of a measurement. */
export type Ends = { a: LatLon | null; b: LatLon | null };

/** Enter while measuring: the start, the end, and then a new start. Null: nothing, the end can't be where the start is. */
export function measureEnter({ a, b }: Ends, at: LatLon): Ends | null {
  if (!a || b) return { a: at, b: null };
  return samePoint(a, at) ? null : { a, b: at };
}

/** Backspace while measuring: the end goes, then the start; `n` is which it was. Null: there's none. */
export function measureBack({ a, b }: Ends): { ends: Ends; n: 1 | 2 } | null {
  if (!a) return null;
  return b ? { ends: { a, b: null }, n: 2 } : { ends: { a: null, b: null }, n: 1 };
}

/** The points of what's being drawn, each with the shape that ended there (the first has none). */
export type DrawPoint = { at: LatLon; id?: string };

/** Where the next shape starts: the pen goes on from its last point, a line, arrow or circle is done with its second. */
export const openPoint = (tool: DrawKind | null, points: readonly DrawPoint[]): DrawPoint | undefined => (tool === "pen" ? points.at(-1) : points.length === 1 ? points[0] : undefined);

/** Enter while drawing: `start` a line, make the `shape` from the open point to here, `finish` the pen's line (twice in one place), open the `text` field. Null: nothing. */
export function drawEnter(tool: DrawKind | null, points: readonly DrawPoint[], at: LatLon): { does: "start" } | { does: "finish" } | { does: "text" } | { does: "shape"; from: LatLon } | null {
  if (!tool) return null;
  if (tool === "text") return { does: "text" };
  const open = openPoint(tool, points);
  if (!open) return { does: "start" };
  if (!samePoint(open.at, at)) return { does: "shape", from: open.at };
  return tool === "pen" && points.length > 1 ? { does: "finish" } : null;
}

/** Backspace while drawing: the points left, and whether the shape that ended at the last goes too. Null: nothing, or something drawn since (`top`: the newest shape) is on top of it. */
export function drawBack(points: readonly DrawPoint[], top: string | undefined): { points: DrawPoint[]; shape: boolean } | null {
  const last = points.at(-1);
  if (!last || (last.id && last.id !== top)) return null;
  return { points: points.slice(0, -1), shape: !!last.id };
}
