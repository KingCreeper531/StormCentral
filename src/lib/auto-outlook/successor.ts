import type { AutoArea } from "./types";
import { partsOf, holds, shapeOf, spreadOver } from "./official";

/** Less than this of the old area in any new one, and it isn't the same any more. */
const SAME = 0.25;

/** The new outlook's area that covers most of an old one: every hourly file names its areas anew. Null when none covers a good part. */
export function successor(old: AutoArea, areas: readonly AutoArea[]): AutoArea | null {
  const points = spreadOver(old, 14);
  let best: AutoArea | null = null;
  let most = 0;
  for (const a of areas) {
    const parts = partsOf(shapeOf(a));
    const share = points.filter((p) => holds(parts, p.lon, p.lat)).length / (points.length || 1);
    if (share > most) [best, most] = [a, share];
  }
  return most >= SAME ? best : null;
}
