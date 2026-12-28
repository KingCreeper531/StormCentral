/**
 * The process that loads and reads other countries' warnings (built by scripts/build-world-worker.mjs). Whatever a file
 * does to it, the app goes on: keep.ts stops it when it takes too long or too much memory, and starts another.
 */
import type { WeatherAlert } from "../../api/types";
import { encodePack, measure } from "../../hazard-packs";
import type { Exact } from "../../world/shape";
import { sourceOf } from "../../world/sources";
import type { CountryRead, IssuerWords, WorldWarning } from "../../world/types";
import { gather, newMemory, type Memory } from "./gather";

export type Asked = { source: string; now: number };
export type Answered =
  | { source: string; failed: string }
  | {
      source: string;
      read: CountryRead;
      /** Without their shapes, which only the pack has. */
      warnings: WorldWarning[];
      /** [west, south, east, north] around all of it; null when nothing is drawn. */
      box: readonly [number, number, number, number] | null;
      pack: Uint8Array<ArrayBuffer>;
      /** The shapes as they were drawn, by the warning's id. Only our server has these. */
      exact: Record<string, Exact>;
      /** What each of them lies in: [west, south, east, north]. */
      boxes: Record<string, readonly [number, number, number, number]>;
      /** By the warning's id. */
      words: Record<string, IssuerWords[]>;
    };

/** More than a continent's worst day so far. What's beyond is counted as unread, never silently left out. */
const WARNINGS_MOST = 3_000;
const memories = new Map<string, Memory>();

function around(shape: Exact): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [ring] of shape)
    for (let i = 0; i < ring!.length; i += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], ring![i]!), Math.min(box[1], ring![i + 1]!), Math.max(box[2], ring![i]!), Math.max(box[3], ring![i + 1]!)];
  return box;
}

async function answer({ source: id, now }: Asked): Promise<Answered> {
  const source = sourceOf(id)!;
  let memory = memories.get(id);
  if (!memory) memories.set(id, (memory = newMemory()));
  try {
    const { read, out } = await gather(source, memory, now);
    const kept = out.slice(0, WARNINGS_MOST);
    const boxes = kept.filter((o) => o.warning.area).map((o) => measure(o.warning.area!.geometry).box);
    const pick = (i: 0 | 1 | 2 | 3, how: (...n: number[]) => number) => boxes.reduce((a, b) => how(a, b[i]), boxes[0]![i]);
    return {
      source: id,
      read: { ...read, unread: read.unread + out.length - kept.length },
      warnings: kept.map((o) => ({ ...o.warning, ...(o.warning.area && { area: { ...o.warning.area, geometry: null as never } }) })),
      box: boxes.length ? [pick(0, Math.min), pick(1, Math.min), pick(2, Math.max), pick(3, Math.max)] : null,
      // The map's packs keep an outline and whatever stands beside it: here only what the map draws by.
      pack: encodePack(kept.filter((o) => o.warning.area).map(({ warning: w }) => ({ id: w.id, geometry: w.area!.geometry }) as unknown as WeatherAlert)),
      exact: Object.fromEntries(kept.filter((o) => o.exact.length).map((o) => [o.warning.id, o.exact])),
      boxes: Object.fromEntries(kept.filter((o) => o.exact.length).map((o) => [o.warning.id, around(o.exact)])),
      words: Object.fromEntries(kept.map((o) => [o.warning.id, o.words])),
    };
  } catch (err) {
    return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" };
  }
}

process.on("message", async (asked: Asked) => process.send?.(await answer(asked)));
// The app is gone, or has given up on this one.
process.on("disconnect", () => process.exit());
